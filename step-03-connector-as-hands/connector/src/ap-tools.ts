import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { forTenant, type TenantDatabase } from "./db";
import type { Tenant } from "./tenant";
import { markUntrusted } from "./untrusted";
import { AP_INVOICE_LINES_SQL, AP_INVOICE_SQL, AP_LIST_OPEN_SQL, AP_ORDER_TOTALS_SQL, AP_RECEIPTS_SQL, AP_UNUSED_CREDITS_SQL, AP_ORDER_INVOICES_SQL, AP_PO_SQL } from "./ap-queries";

type ToolErrorResult = { isError: true; content: { type: "text"; text: string }[] };
type Helpers = {
  toolError: (text: string) => ToolErrorResult;
  safely: <T>(action: string, work: () => Promise<T>) => Promise<T | ToolErrorResult>;
};

const InvoiceSummary = z.object({
  invoice_number: z.string(), supplier: z.string(), po_ref: z.string().nullable(),
  invoice_date: z.string(), due_date: z.string(), currency: z.string(), total: z.number(),
});
const Credit = z.object({
  credit_number: z.string(), supplier: z.string(), against_invoice: z.string().nullable(), currency: z.string(),
  amount: z.number(), used: z.number(), available: z.number(), remarks: z.string().nullable(),
});
const Line = z.object({ product: z.string(), description: z.string(), quantity: z.number(), unit_price: z.number() });
const Invoice = InvoiceSummary.extend({ status: z.string(), remarks: z.string().nullable(), lines: z.array(Line), supplier_credits: z.array(Credit) });
const Receipts = z.object({
  po_ref: z.string(),
  deliveries: z.array(z.object({ receipt_number: z.string(), received_date: z.string(), product: z.string(), quantity: z.number() })),
  totals: z.array(z.object({ product: z.string(), received: z.number(), billed: z.number() })),
  invoices_billing_this_order: z.array(z.string()),
});

type Summary = z.infer<typeof InvoiceSummary>;
type CreditRow = z.infer<typeof Credit>;

/** Everything here was typed by a supplier or copied from their paper, so it goes to the model marked as data. */
const asData = (value: unknown) => ({ type: "text" as const, text: markUntrusted(JSON.stringify(value)) });
const readOnly = { readOnlyHint: true, openWorldHint: false };

/**
 * The AP desk worker's reads (get_purchase_order is the step 21 tool). Read-only, and none takes a company or a user:
 * both come from the verified token.
 */
export function registerApTools(server: McpServer, tenant: TenantDatabase, identity: Tenant, { toolError, safely }: Helpers): void {
  server.registerTool(
    "list_open_invoices",
    {
      title: "Open supplier invoices",
      description:
        "List the company's open supplier invoices, oldest first, one page at a time, plus the supplier credits that are not used up. " +
        "Call it first when checking what is waiting to be paid. If next_cursor is not null, call again with it. Read-only.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(100).default(50).describe("How many invoices in this page, 1 to 100."),
        cursor: z.string().regex(/^\d{1,18}$/).optional().describe("next_cursor from the previous page."),
      }),
      outputSchema: z.object({ invoices: z.array(InvoiceSummary), next_cursor: z.string().nullable(), unused_credits: z.array(Credit) }),
      annotations: readOnly,
    },
    async ({ limit, cursor }) =>
      safely("list open invoices", async () => {
        const page = await forTenant(tenant, async (c) => ({
          rows: (await c.query<Summary & { id: string }>(AP_LIST_OPEN_SQL, [identity.orgId, cursor ?? "0", limit + 1])).rows,
          credits: (await c.query<CreditRow>(AP_UNUSED_CREDITS_SQL, [identity.orgId, null])).rows,
        }));
        const rows = page.rows.slice(0, limit);
        const data = {
          invoices: rows.map(({ id: _, ...invoice }) => invoice),
          next_cursor: page.rows.length > limit ? rows.at(-1)!.id : null,
          unused_credits: page.credits,
        };
        return { content: [asData(data)], structuredContent: data };
      }),
  );

  server.registerTool(
    "get_invoice",
    {
      title: "One supplier invoice",
      description: "One supplier invoice with its lines, and the unused credits from the same supplier. Read-only.",
      inputSchema: z.object({ invoice_number: z.string().trim().min(1).max(40).describe("The supplier's invoice number.") }),
      outputSchema: Invoice,
      annotations: readOnly,
    },
    async ({ invoice_number }) =>
      safely("get the invoice", async () => {
        const data = await forTenant(tenant, async (c) => {
          const head = (await c.query<Summary & { id: string; supplier_id: string; status: string; remarks: string | null }>(AP_INVOICE_SQL, [identity.orgId, invoice_number])).rows[0];
          if (!head) return null;
          const { id, supplier_id, ...invoice } = head;
          const lines = (await c.query<z.infer<typeof Line>>(AP_INVOICE_LINES_SQL, [identity.orgId, id])).rows;
          const supplier_credits = (await c.query<CreditRow>(AP_UNUSED_CREDITS_SQL, [identity.orgId, supplier_id])).rows;
          return { ...invoice, lines, supplier_credits };
        });
        if (!data) return toolError(`No invoice ${invoice_number} in this company's records. Do not guess it.`);
        return { content: [asData(data)], structuredContent: data };
      }),
  );

  server.registerTool(
    "get_goods_receipt",
    {
      title: "Deliveries against a purchase order",
      description:
        "Every delivery received against one purchase order, with totals received and totals billed by all invoices on that order. " +
        "Use it to check a billed quantity and to tell a second bill for a second delivery from a copy. Read-only.",
      inputSchema: z.object({ po_ref: z.string().trim().min(1).max(40).describe("The purchase order reference.") }),
      outputSchema: Receipts,
      annotations: readOnly,
    },
    async ({ po_ref }) =>
      safely("get the deliveries", async () => {
        const data = await forTenant(tenant, async (c) => {
          const po = (await c.query<{ po_id: string }>(AP_PO_SQL, [identity.orgId, po_ref])).rows[0];
          if (!po) return null;
          const params = [identity.orgId, po.po_id];
          return {
            po_ref,
            deliveries: (await c.query<z.infer<typeof Receipts>["deliveries"][number]>(AP_RECEIPTS_SQL, params)).rows,
            totals: (await c.query<z.infer<typeof Receipts>["totals"][number]>(AP_ORDER_TOTALS_SQL, params)).rows,
            invoices_billing_this_order: (await c.query<{ invoice_no: string }>(AP_ORDER_INVOICES_SQL, params)).rows.map((r) => r.invoice_no),
          };
        });
        if (!data) return toolError(`No purchase order ${po_ref} in this company's records. Do not guess it.`);
        return { content: [asData(data)], structuredContent: data };
      }),
  );
}
