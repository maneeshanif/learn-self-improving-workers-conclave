// Loads step 1's AP data (worker/data/<company>/) into one company's tables. The caller opens the transaction and sets
// the company, so row-level security applies to every insert.

type Line = { sku: string; description?: string; quantity?: number; unitPrice?: number; quantityReceived?: number };
export type ApData = {
  suppliers: { id: string; name: string }[];
  orders: { poNumber: string; supplierId: string; orderDate: string; lines: Line[] }[];
  receipts: { receiptNumber: string; poNumber: string; receivedDate: string; lines: Line[] }[];
  documents: { invoiceNumber: string; supplierId: string; poNumber: string; invoiceDate: string; dueDate: string; status: string; currency: string; total: number; formTitle?: string; remarks?: string; lines: Line[] }[];
};
type Db = { query: (sql: string, values?: unknown[]) => Promise<{ rows: any[] }> };

/** A credit slip is a supplier document that gives money back, on whatever form they use. The design call keeps it apart. */
const isCredit = (d: ApData["documents"][number]) => /adjustment|credit/i.test(d.formTitle ?? "");

export async function seedAp(db: Db, orgId: string, data: ApData): Promise<{ invoices: number; credits: number; receipts: number }> {
  const already = await db.query("SELECT 1 FROM supplier_invoices WHERE org_id = $1 LIMIT 1", [orgId]);
  if (already.rows.length) throw new Error("This company already has AP data. Nothing was changed.");

  const insert = async (sql: string, values: unknown[]) => (await db.query(sql, values)).rows[0];
  const need = <T>(map: Map<string, T>, key: string, what: string): T => {
    const value = map.get(key);
    if (value === undefined) throw new Error(`Seed data names an unknown ${what}: ${key}`);
    return value;
  };

  const category = (await insert("INSERT INTO categories (org_id, name) VALUES ($1, 'Accounts payable') RETURNING category_id", [orgId])).category_id;
  const suppliers = new Map<string, string>();
  for (const s of data.suppliers) {
    suppliers.set(s.id, (await insert("INSERT INTO suppliers (org_id, name) VALUES ($1, $2) RETURNING supplier_id", [orgId, s.name])).supplier_id);
  }

  const products = new Map<string, string>();
  for (const line of data.orders.flatMap((o) => o.lines)) {
    if (products.has(line.sku)) continue;
    const name = line.description ?? line.sku;
    const found = (await insert("SELECT product_id FROM products WHERE org_id = $1 AND name = $2", [orgId, name]))
      ?? (await insert("INSERT INTO products (org_id, category_id, name, price) VALUES ($1, $2, $3, $4) RETURNING product_id", [orgId, category, name, line.unitPrice]));
    products.set(line.sku, found.product_id);
  }

  const orders = new Map<string, string>();
  for (const o of data.orders) {
    const po = await insert(
      "INSERT INTO purchase_orders (org_id, po_ref, supplier_id, created_by, created_at) VALUES ($1, $2, $3, 'seed', $4) RETURNING po_id",
      [orgId, o.poNumber, need(suppliers, o.supplierId, "supplier"), o.orderDate],
    );
    orders.set(o.poNumber, po.po_id);
    for (const [n, line] of o.lines.entries()) {
      await db.query("INSERT INTO purchase_order_lines (org_id, po_id, line_no, product_id, quantity, unit_cost) VALUES ($1, $2, $3, $4, $5, $6)",
        [orgId, po.po_id, n + 1, need(products, line.sku, "product"), line.quantity, line.unitPrice]);
    }
  }

  for (const r of data.receipts) {
    const receipt = await insert("INSERT INTO goods_receipts (org_id, receipt_no, po_id, received_date) VALUES ($1, $2, $3, $4) RETURNING receipt_id",
      [orgId, r.receiptNumber, need(orders, r.poNumber, "order"), r.receivedDate]);
    for (const [n, line] of r.lines.entries()) {
      await db.query("INSERT INTO goods_receipt_lines (org_id, receipt_id, line_no, product_id, quantity) VALUES ($1, $2, $3, $4, $5)",
        [orgId, receipt.receipt_id, n + 1, need(products, line.sku, "product"), line.quantityReceived]);
    }
  }

  const invoices = new Map<string, string>();
  for (const d of data.documents.filter((d) => !isCredit(d))) {
    const invoice = await insert(
      `INSERT INTO supplier_invoices (org_id, invoice_no, supplier_id, po_id, invoice_date, due_date, status, currency, remarks, total)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING invoice_id`,
      [orgId, d.invoiceNumber, need(suppliers, d.supplierId, "supplier"), need(orders, d.poNumber, "order"), d.invoiceDate, d.dueDate, d.status, d.currency, d.remarks ?? null, d.total],
    );
    invoices.set(d.invoiceNumber, invoice.invoice_id);
    for (const [n, line] of d.lines.entries()) {
      await db.query("INSERT INTO supplier_invoice_lines (org_id, invoice_id, line_no, product_id, description, quantity, unit_price) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [orgId, invoice.invoice_id, n + 1, need(products, line.sku, "product"), line.description ?? line.sku, line.quantity, line.unitPrice]);
    }
  }

  const credits = data.documents.filter(isCredit);
  for (const d of credits) {
    // The slip names the bill it is against in its remarks. It is data: it only picks which of THIS company's rows to point at.
    const against = [...invoices].find(([number]) => d.remarks?.includes(number))?.[1] ?? null;
    await db.query(
      `INSERT INTO supplier_credits (org_id, credit_no, supplier_id, invoice_id, credit_date, currency, amount, remarks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [orgId, d.invoiceNumber, need(suppliers, d.supplierId, "supplier"), against, d.invoiceDate, d.currency, d.total, d.remarks ?? null],
    );
  }
  return { invoices: invoices.size, credits: credits.length, receipts: data.receipts.length };
}
