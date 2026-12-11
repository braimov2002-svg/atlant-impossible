-- One счёт-фактура can cover the products of several objects: each object it covers is listed here.
CREATE TABLE invoice_objects (
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  object_id INTEGER NOT NULL REFERENCES objects(id),
  PRIMARY KEY (invoice_id, object_id)
);
-- Invoices saved before this: their one object becomes the first row.
INSERT OR IGNORE INTO invoice_objects (invoice_id, object_id)
  SELECT id, object_id FROM invoices WHERE object_id IS NOT NULL;
