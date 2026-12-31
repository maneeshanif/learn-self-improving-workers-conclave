import { z } from "zod";
import type { Snapshot } from "./approvals.ts";

export const Verdict = z.strictObject({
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
const InvoiceAnswer = z.object({ invoice_number: z.string(), lines: z.array(z.object({ product: z.string(), quantity: z.number(), unit_price: z.number() })) });
const OrderAnswer = z.object({ po_ref: z.string(), lines: z.array(z.object({ product: z.string(), quantity: z.number(), unit_cost: z.number() })) });
const ReceiptAnswer = z.object({
  po_ref: z.string(),
  totals: z.array(z.object({ product: z.string(), received: z.number(), billed: z.number() })),
  invoices_billing_this_order: z.array(z.string()),
});

// The learner's match rule (NOTES.md, step 3): price within 2% of the order's, either way.
const PRICE_TOLERANCE = 0.02;
type PricedLine = Snapshot["invoices"][number][1][number];

/** A connector answer is JSON, or a line of prose marking it as data with the JSON after it. */
function jsonIn(text: string): unknown {
  for (const candidate of [text, text.slice(text.indexOf("\n") + 1)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next shape
    }
  }
  return undefined;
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
  const invoices = new Map<string, PricedLine[]>();
  const orders = new Map<string, PricedLine[]>();
  const receipts = new Map<string, Snapshot["receipts"][number][1]>();

  /** Called for every successful read on the connector. */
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
    if (name === "get_invoice") {
      const invoice = InvoiceAnswer.safeParse(jsonIn(resultText));
      if (invoice.success) invoices.set(invoice.data.invoice_number, invoice.data.lines.map((l) => ({ product: l.product, quantity: l.quantity, price: l.unit_price })));
      return;
    }
    if (name === "get_purchase_order") {
      const answer = OrderAnswer.safeParse(jsonIn(resultText));
      if (answer.success) orders.set(answer.data.po_ref, answer.data.lines.map((l) => ({ product: l.product, quantity: l.quantity, price: l.unit_cost })));
    }
    if (name === "get_goods_receipt") {
      const answer = ReceiptAnswer.safeParse(jsonIn(resultText));
      if (answer.success) receipts.set(answer.data.po_ref, { totals: answer.data.totals, bills: answer.data.invoices_billing_this_order });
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

  /**
   * Why an invoice may not be proposed for payment, or nothing. Worked out here from the records the worker read:
   * the model's verdict has to be "match" too, but it is never enough.
   */
  function refusal(invoice: string): string | undefined {
    const po = open.get(invoice);
    if (po === undefined) return "it is not an open invoice of this company";
    if (verdicts.get(invoice)?.verdict !== "match") return "it has no saved verdict of match";
    if (credited.has(invoice)) return "it has an unused credit against it";
    const billed = invoices.get(invoice);
    const ordered = po ? orders.get(po) : undefined;
    const receipt = po ? receipts.get(po) : undefined;
    if (!billed?.length || !ordered || !receipt) return "its lines, purchase order and goods receipt were not all read";
    const products = new Set([...billed, ...ordered].map((l) => l.product));
    for (const product of products) {
      const mine = billed.filter((l) => l.product === product);
      const theirs = ordered.filter((l) => l.product === product);
      const quantity = (lines: PricedLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0);
      const total = receipt.totals.find((t) => t.product === product);
      if (!theirs.length || quantity(mine) !== quantity(theirs)) return `the billed quantity of ${product} is not the ordered quantity`;
      if (!total || total.received !== quantity(mine)) return `the billed quantity of ${product} is not the received quantity`;
      if (mine.some((l) => theirs.every((t) => Math.abs(l.price - t.price) > t.price * PRICE_TOLERANCE + 1e-9))) return `the price of ${product} is more than 2% from the order`;
      // Of two bills for one delivery, only the earlier one (the connector lists them oldest first) can be proposed.
      if (total.billed > total.received && receipt.bills[0] !== invoice) return "it is a second bill for the same delivery";
    }
    return undefined;
  }

  const snapshot = (): Snapshot => ({
    open: [...open], lookedUp: [...lookedUp], credited: [...credited], verdicts: [...verdicts.values()],
    invoices: [...invoices], orders: [...orders], receipts: [...receipts], listComplete,
  });

  function restore(saved: Snapshot): void {
    for (const [k, v] of saved.open) open.set(k, v);
    for (const k of saved.lookedUp) lookedUp.add(k);
    for (const k of saved.credited) credited.add(k);
    for (const v of saved.verdicts) verdicts.set(v.invoice_number, v);
    for (const [k, v] of saved.invoices) invoices.set(k, v);
    for (const [k, v] of saved.orders) orders.set(k, v);
    for (const [k, v] of saved.receipts) receipts.set(k, v);
    listComplete = saved.listComplete;
  }

  const reasonFor = (invoice: string) => verdicts.get(invoice)?.reason ?? "";

  return { run, observe, report, refusal, snapshot, restore, reasonFor };
}
