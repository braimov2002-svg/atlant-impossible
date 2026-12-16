-- Счёт-фактура matching: the specification number of a delivery, kept on the receipt and on the invoice.
-- receipts.invoice_no already links a receipt to its счёт-фактура number.
ALTER TABLE receipts ADD COLUMN spec_no TEXT NOT NULL DEFAULT '';
ALTER TABLE invoices ADD COLUMN spec_no TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS receipts_invoice_no ON receipts (invoice_no);
