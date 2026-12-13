-- The concrete section: grades (марка) saved as they are typed, and each delivery of concrete in m³.
CREATE TABLE concrete_grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE
);

CREATE TABLE concrete_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES concrete_grades(id),
  qty REAL NOT NULL,
  supplier_id INTEGER REFERENCES suppliers(id),
  object_id INTEGER REFERENCES objects(id),
  invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX concrete_deliveries_date ON concrete_deliveries(date);
CREATE INDEX concrete_deliveries_object ON concrete_deliveries(object_id);
CREATE INDEX concrete_deliveries_invoice ON concrete_deliveries(invoice_id);
