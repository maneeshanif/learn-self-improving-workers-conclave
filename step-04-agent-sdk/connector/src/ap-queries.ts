// SQL for the AP desk worker's read-only tools. $1 is always the company from the verified token; row-level security
// applies it again in the database.

const SUMMARY = `
  i.invoice_no AS invoice_number, s.name AS supplier, o.po_ref,
  to_char(i.invoice_date, 'YYYY-MM-DD') AS invoice_date, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
  i.currency, i.total::float8 AS total`;
const FROM_INVOICES = `
  FROM supplier_invoices i
  JOIN suppliers s ON s.org_id = i.org_id AND s.supplier_id = i.supplier_id
  LEFT JOIN purchase_orders o ON o.org_id = i.org_id AND o.po_id = i.po_id`;

/** $2 = last invoice_id already seen, $3 = page size. */
export const AP_LIST_OPEN_SQL = `
  SELECT i.invoice_id::text AS id, ${SUMMARY} ${FROM_INVOICES}
   WHERE i.org_id = $1 AND i.status = 'open' AND i.invoice_id > $2::bigint
   ORDER BY i.invoice_id LIMIT $3`;

export const AP_INVOICE_SQL = `
  SELECT i.invoice_id::text AS id, i.supplier_id::text AS supplier_id, i.status, i.remarks, ${SUMMARY} ${FROM_INVOICES}
   WHERE i.org_id = $1 AND i.invoice_no = $2`;

/** $2 = invoice_id. */
export const AP_INVOICE_LINES_SQL = `
  SELECT p.name AS product, l.description, l.quantity, l.unit_price::float8 AS unit_price
    FROM supplier_invoice_lines l
    JOIN products p ON p.org_id = l.org_id AND p.product_id = l.product_id
   WHERE l.org_id = $1 AND l.invoice_id = $2::bigint
   ORDER BY l.line_no`;

/** Credits with something left. $2 = supplier_id, or NULL for every supplier. */
export const AP_UNUSED_CREDITS_SQL = `
  SELECT c.credit_no AS credit_number, s.name AS supplier, i.invoice_no AS against_invoice, c.currency,
         c.amount::float8 AS amount, c.used_amount::float8 AS used, (c.amount - c.used_amount)::float8 AS available, c.remarks
    FROM supplier_credits c
    JOIN suppliers s ON s.org_id = c.org_id AND s.supplier_id = c.supplier_id
    LEFT JOIN supplier_invoices i ON i.org_id = c.org_id AND i.invoice_id = c.invoice_id
   WHERE c.org_id = $1 AND c.used_amount < c.amount AND ($2::bigint IS NULL OR c.supplier_id = $2::bigint)
   ORDER BY c.credit_id
   LIMIT 100`;

export const AP_PO_SQL = `SELECT po_id::text AS po_id FROM purchase_orders WHERE org_id = $1 AND po_ref = $2`;

/** $2 = po_id, here and below. */
export const AP_RECEIPTS_SQL = `
  SELECT r.receipt_no AS receipt_number, to_char(r.received_date, 'YYYY-MM-DD') AS received_date, p.name AS product, l.quantity
    FROM goods_receipts r
    JOIN goods_receipt_lines l ON l.org_id = r.org_id AND l.receipt_id = r.receipt_id
    JOIN products p ON p.org_id = l.org_id AND p.product_id = l.product_id
   WHERE r.org_id = $1 AND r.po_id = $2::bigint
   ORDER BY r.received_date, r.receipt_id, l.line_no`;

/** Received and billed per product. Each side is summed on its own, so joining them can't count anything twice. */
export const AP_ORDER_TOTALS_SQL = `
  WITH received AS (
    SELECT l.product_id, sum(l.quantity) AS quantity
      FROM goods_receipts r JOIN goods_receipt_lines l ON l.org_id = r.org_id AND l.receipt_id = r.receipt_id
     WHERE r.org_id = $1 AND r.po_id = $2::bigint GROUP BY l.product_id
  ), billed AS (
    SELECT l.product_id, sum(l.quantity) AS quantity
      FROM supplier_invoices i JOIN supplier_invoice_lines l ON l.org_id = i.org_id AND l.invoice_id = i.invoice_id
     WHERE i.org_id = $1 AND i.po_id = $2::bigint GROUP BY l.product_id
  )
  SELECT p.name AS product, coalesce(received.quantity, 0)::int AS received, coalesce(billed.quantity, 0)::int AS billed
    FROM received
    FULL JOIN billed USING (product_id)
    JOIN products p ON p.org_id = $1 AND p.product_id = coalesce(received.product_id, billed.product_id)
   ORDER BY p.name`;

export const AP_ORDER_INVOICES_SQL = `SELECT invoice_no FROM supplier_invoices WHERE org_id = $1 AND po_id = $2::bigint ORDER BY invoice_date, invoice_id`;
