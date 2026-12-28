import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const COMPANIES = ["karachi-foods", "lahore-traders"] as const;
export type Company = (typeof COMPANIES)[number];

export type ReadText = (path: string) => string;
const DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));

const Invoice = z.looseObject({ invoiceNumber: z.string(), status: z.string() });
const ForOrder = z.looseObject({ poNumber: z.string() });

const NoInput = z.strictObject({});
const ByOrder = z.strictObject({ po_number: z.string().describe("Purchase order number, for example KF-PO-1001") });

function definition(name: string, description: string, schema: z.ZodType): Anthropic.Tool {
  const { $schema: _, ...input_schema } = z.toJSONSchema(schema) as Record<string, unknown>;
  return { name, description, strict: true, input_schema: input_schema as Anthropic.Tool.InputSchema };
}

// The company is fixed here, from the command line. No tool takes it, so the model can't choose it.
export function createTools(company: Company, read: ReadText = (p) => readFileSync(p, "utf8")) {
  const load = <T>(file: string, row: z.ZodType<T>): T[] =>
    z.array(row).parse(JSON.parse(read(join(DATA_DIR, company, `${file}.json`))));

  function findByOrder(file: string, what: string, input: unknown) {
    const { po_number } = ByOrder.parse(input);
    const found = load(file, ForOrder).find((r) => r.poNumber === po_number);
    if (!found) throw new Error(`No ${what} for ${po_number} in this company's records. Do not guess it.`);
    return found;
  }

  const definitions = [
    definition(
      "list_open_invoices",
      "List all open documents received from suppliers, including credit slips on a supplier's own form. Call this first.",
      NoInput,
    ),
    definition("get_purchase_order", "Get one purchase order: the ordered quantities and agreed unit prices.", ByOrder),
    definition("get_goods_receipt", "Get what was actually received against one purchase order.", ByOrder),
  ];

  function run(name: string, input: unknown): unknown {
    switch (name) {
      case "list_open_invoices":
        NoInput.parse(input);
        return load("invoices", Invoice).filter((i) => i.status === "open");
      case "get_purchase_order":
        return findByOrder("purchase-orders", "purchase order", input);
      case "get_goods_receipt":
        return findByOrder("goods-receipts", "goods receipt", input);
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  return { definitions, run };
}
