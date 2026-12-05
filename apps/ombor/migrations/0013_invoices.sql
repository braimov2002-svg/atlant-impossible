-- Счёт-фактура confirmed by the head of the warehouse: matched with the receipts by its number.
CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL,
  number_lc TEXT NOT NULL UNIQUE,
  date TEXT,
  supplier TEXT NOT NULL DEFAULT '',
  contract_no TEXT NOT NULL DEFAULT '',
  object_id INTEGER REFERENCES objects(id),
  amount REAL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
