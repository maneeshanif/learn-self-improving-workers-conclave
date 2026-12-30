-- Step 3 (Part II), migration 19: accounts payable, read by the AP desk worker.
--
-- Suppliers, purchase orders and their lines already exist (migration 17). This adds what was delivered, what was billed
-- and what the supplier owes back. The shape follows the design call in NOTES.md:
--   * every delivery is its own dated row (goods_receipts), so "received" is a sum and history is never overwritten;
--   * a supplier credit is its own table, with a positive amount and how much of it has been used;
--   * two look-alike invoices are BOTH kept (no unique key on goods or amount): the worker flags them for a person.

CREATE TABLE goods_receipts (
  org_id         text   NOT NULL,
  receipt_id     bigint GENERATED ALWAYS AS IDENTITY,
  receipt_no     text   NOT NULL CHECK (char_length(receipt_no) BETWEEN 1 AND 40),
  po_id          bigint NOT NULL,
  received_date  date   NOT NULL,
  PRIMARY KEY (org_id, receipt_id),
  UNIQUE (org_id, receipt_no),
  FOREIGN KEY (org_id, po_id) REFERENCES purchase_orders (org_id, po_id)
);

CREATE TABLE goods_receipt_lines (
  org_id      text   NOT NULL,
  receipt_id  bigint NOT NULL,
  line_no     int    NOT NULL,
  product_id  bigint NOT NULL,
  quantity    int    NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (org_id, receipt_id, line_no),
  FOREIGN KEY (org_id, receipt_id) REFERENCES goods_receipts (org_id, receipt_id),
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

CREATE TABLE supplier_invoices (
  org_id        text   NOT NULL,
  invoice_id    bigint GENERATED ALWAYS AS IDENTITY,
  invoice_no    text   NOT NULL CHECK (char_length(invoice_no) BETWEEN 1 AND 40),
  supplier_id   bigint NOT NULL,
  po_id         bigint,
  invoice_date  date   NOT NULL,
  due_date      date   NOT NULL,
  status        text   NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid')),
  currency      text   NOT NULL CHECK (char_length(currency) = 3),
  remarks       text   CHECK (char_length(remarks) <= 1000),   -- the supplier's words: untrusted data
  total         numeric(14, 2) NOT NULL CHECK (total >= 0),
  PRIMARY KEY (org_id, invoice_id),
  UNIQUE (org_id, invoice_no),
  FOREIGN KEY (org_id, supplier_id) REFERENCES suppliers (org_id, supplier_id),
  FOREIGN KEY (org_id, po_id)       REFERENCES purchase_orders (org_id, po_id)
);

CREATE TABLE supplier_invoice_lines (
  org_id       text   NOT NULL,
  invoice_id   bigint NOT NULL,
  line_no      int    NOT NULL,
  product_id   bigint NOT NULL,
  description  text   NOT NULL CHECK (char_length(description) <= 300),
  quantity     int    NOT NULL CHECK (quantity >= 1),
  unit_price   numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, invoice_id, line_no),
  FOREIGN KEY (org_id, invoice_id) REFERENCES supplier_invoices (org_id, invoice_id),
  FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

CREATE TABLE supplier_credits (
  org_id       text   NOT NULL,
  credit_id    bigint GENERATED ALWAYS AS IDENTITY,
  credit_no    text   NOT NULL CHECK (char_length(credit_no) BETWEEN 1 AND 40),
  supplier_id  bigint NOT NULL,
  invoice_id   bigint,                                        -- the invoice the supplier says it is against
  credit_date  date   NOT NULL,
  currency     text   NOT NULL CHECK (char_length(currency) = 3),
  amount       numeric(14, 2) NOT NULL CHECK (amount > 0),
  used_amount  numeric(14, 2) NOT NULL DEFAULT 0 CHECK (used_amount >= 0),
  remarks      text   CHECK (char_length(remarks) <= 1000),   -- untrusted data
  PRIMARY KEY (org_id, credit_id),
  UNIQUE (org_id, credit_no),
  CHECK (used_amount <= amount),
  FOREIGN KEY (org_id, supplier_id) REFERENCES suppliers (org_id, supplier_id),
  FOREIGN KEY (org_id, invoice_id)  REFERENCES supplier_invoices (org_id, invoice_id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['goods_receipts', 'goods_receipt_lines', 'supplier_invoices', 'supplier_invoice_lines', 'supplier_credits'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

-- The Worker only reads these. Writes to the books go through the action layer (step 12), not through this role.
GRANT SELECT ON goods_receipts, goods_receipt_lines, supplier_invoices, supplier_invoice_lines, supplier_credits TO stockroom_app;
