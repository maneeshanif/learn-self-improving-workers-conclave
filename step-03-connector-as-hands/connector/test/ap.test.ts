import { env } from "cloudflare:workers";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAp, type ApData } from "../scripts/seed-ap-lib";
import kSuppliers from "../../worker/data/karachi-foods/suppliers.json";
import kOrders from "../../worker/data/karachi-foods/purchase-orders.json";
import kReceipts from "../../worker/data/karachi-foods/goods-receipts.json";
import kDocuments from "../../worker/data/karachi-foods/invoices.json";
import lSuppliers from "../../worker/data/lahore-traders/suppliers.json";
import lOrders from "../../worker/data/lahore-traders/purchase-orders.json";
import lReceipts from "../../worker/data/lahore-traders/goods-receipts.json";
import lDocuments from "../../worker/data/lahore-traders/invoices.json";
import { callTool, persona, textOf, type Persona } from "./helpers";

const karachi: ApData = { suppliers: kSuppliers, orders: kOrders, receipts: kReceipts, documents: kDocuments };
const lahore: ApData = { suppliers: lSuppliers, orders: lOrders, receipts: lReceipts, documents: lDocuments };

async function seed(orgId: string, data: ApData) {
  const client = new pg.Client({ connectionString: (env as unknown as { OWNER_DATABASE_URL: string }).OWNER_DATABASE_URL });
  client.on("error", () => {});
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    await seedAp(client, orgId, data);
    await client.query("COMMIT");
  } finally {
    await client.end().catch(() => {});
  }
}

let k: Persona;
let l: Persona;
beforeAll(async () => {
  k = await persona("ap-karachi");
  l = await persona("ap-lahore");
  await seed(k.orgId, karachi);
  await seed(l.orgId, lahore);
});

describe("AP reads", () => {
  it("lists a company's open invoices a page at a time, with the credit slip kept apart", async () => {
    const first = (await callTool(k.token, "list_open_invoices", { limit: 10 })).structuredContent!;
    const second = (await callTool(k.token, "list_open_invoices", { limit: 10, cursor: first.next_cursor })).structuredContent!;
    const numbers = [...first.invoices, ...second.invoices].map((i: any) => i.invoice_number);
    expect(numbers).toHaveLength(14);
    expect(new Set(numbers).size).toBe(14);
    expect(second.next_cursor).toBeNull();
    expect(first.unused_credits).toMatchObject([{ credit_number: "KF-WS-17", against_invoice: "KF-INV-3002", amount: 4800, used: 0, available: 4800 }]);
  });

  it("shows a short delivery: received is less than billed", async () => {
    const data = (await callTool(k.token, "get_goods_receipt", { po_ref: "KF-PO-1009" })).structuredContent!;
    expect(data.totals[0].billed - data.totals[0].received).toBe(4);
    expect(data.deliveries.length).toBeGreaterThan(0);
  });

  it("keeps both copies of a duplicate and shows that together they bill twice what arrived", async () => {
    const data = (await callTool(k.token, "get_goods_receipt", { po_ref: "KF-PO-1006" })).structuredContent!;
    expect(data.invoices_billing_this_order).toEqual(["KF-INV-3006", "KF-INV-3107"]);
    expect(data.totals[0].billed).toBe(2 * data.totals[0].received);
  });
});

describe("cross-tenant: one company cannot read the other's AP records through any tool", () => {
  it("get_invoice", async () => {
    for (const number of ["LT-INV-3001", "LT-WS-17"]) {
      const result = await callTool(k.token, "get_invoice", { invoice_number: number });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/No invoice/);
    }
  });

  it("list_open_invoices returns only its own", async () => {
    const data = (await callTool(k.token, "list_open_invoices", { limit: 100 })).structuredContent!;
    expect(JSON.stringify(data)).not.toMatch(/LT-/);
    const other = (await callTool(l.token, "list_open_invoices", { limit: 100 })).structuredContent!;
    expect(data.invoices).toHaveLength(14);
    expect(other.invoices).toHaveLength(14); // both have data, so "nothing of yours" means something
    expect(JSON.stringify(other)).not.toMatch(/KF-/);
  });

  // The Agent SDK checks an answer against the tool's declared output, and refuses one with a field too many.
  it("get_purchase_order returns only the fields its output schema declares", async () => {
    const data = (await callTool(k.token, "get_purchase_order", { po_ref: "KF-PO-1001" })).structuredContent!;
    const lines = data.lines as object[];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(Object.keys(line).sort()).toEqual(["product", "quantity", "unit_cost"]);
  });

  it("get_purchase_order and get_goods_receipt", async () => {
    for (const tool of ["get_purchase_order", "get_goods_receipt"]) {
      const result = await callTool(k.token, tool, { po_ref: "LT-PO-1001" });
      expect(result.isError).toBe(true);
    }
  });
});
