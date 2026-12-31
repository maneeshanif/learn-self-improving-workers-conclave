import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const Verdict = z.strictObject({
  invoice_number: z.string().describe("The invoice_number, or the credit_number for a supplier credit"),
  verdict: z.enum(["match", "mismatch", "needs_person"]),
  reason: z.string().describe("One short sentence with the numbers that decide it"),
});
export type Verdict = z.infer<typeof Verdict>;

// What this worker reads out of the connector's answers. Only the fields it needs.
const Listing = z.object({
  invoices: z.array(z.object({ invoice_number: z.string(), po_ref: z.string().nullable() })),
  unused_credits: z.array(z.object({ credit_number: z.string(), against_invoice: z.string().nullable() })),
  next_cursor: z.string().nullable(),
});
const ByOrder = z.object({ po_ref: z.string() });

function definition(name: string, description: string, schema: z.ZodType): Anthropic.Beta.BetaTool {
  const { $schema: _, ...input_schema } = z.toJSONSchema(schema) as Record<string, unknown>;
  return { name, description, strict: true, input_schema: input_schema as Anthropic.Beta.BetaTool.InputSchema };
}

/** The connector marks its answers as data with a first line of prose; the JSON follows it. */
function jsonIn(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf("\n") + 1));
  } catch {
    return undefined;
  }
}

/**
 * The one tool this program runs itself (record_verdict), and what it remembers of the connector's reads so that code,
 * not the model, can say what was and wasn't checked.
 */
export function createTools() {
  const open = new Map<string, string | null>(); // document number -> purchase order
  const lookedUp = new Set<string>();
  const credited = new Set<string>(); // invoices with an unused credit recorded against them
  const verdicts = new Map<string, Verdict>();
  let listComplete = false;

  /** Called for every successful read the Model API made on the connector. */
  function observe(name: string, input: unknown, resultText: string): void {
    if (name === "list_open_invoices") {
      const page = Listing.safeParse(jsonIn(resultText));
      if (!page.success) return;
      for (const i of page.data.invoices) open.set(i.invoice_number, i.po_ref);
      for (const c of page.data.unused_credits) {
        open.set(c.credit_number, null);
        if (c.against_invoice) credited.add(c.against_invoice);
      }
      listComplete = page.data.next_cursor === null;
      return;
    }
    const order = ByOrder.safeParse(input);
    if (order.success && name === "get_purchase_order") lookedUp.add(`order:${order.data.po_ref}`);
    if (order.success && name === "get_goods_receipt") lookedUp.add(`receipt:${order.data.po_ref}`);
  }

  function run(name: string, input: unknown): unknown {
    if (name !== "record_verdict") throw new Error(`Unknown tool: ${name}`);
    const verdict = Verdict.parse(input);
    if (!open.has(verdict.invoice_number)) throw new Error(`${verdict.invoice_number} is not an open document of this company.`);
    const po = open.get(verdict.invoice_number);
    if (verdict.verdict !== "needs_person" && !(po && lookedUp.has(`order:${po}`) && lookedUp.has(`receipt:${po}`))) {
      throw new Error(`Look up the purchase order and goods receipt${po ? ` for ${po}` : ""} before this verdict.`);
    }
    // The learner's rule (NOTES.md): enforced here, so it can't come out differently from one run to the next.
    if (verdict.verdict === "match" && credited.has(verdict.invoice_number)) {
      throw new Error(`${verdict.invoice_number} has an unused credit against it: if it passes the match rule, it needs a person.`);
    }
    verdicts.set(verdict.invoice_number, verdict);
    return { saved: verdict.invoice_number };
  }

  function report() {
    const all = [...open.keys()];
    return {
      listComplete,
      checked: all.flatMap((n) => verdicts.get(n) ?? []),
      unchecked: all.filter((n) => !verdicts.has(n)),
    };
  }

  const definitions = [
    definition("record_verdict", "Save the verdict for one document, as soon as you have checked it. Verdicts not saved here count as not checked.", Verdict),
  ];

  return { definitions, run, observe, report };
}
