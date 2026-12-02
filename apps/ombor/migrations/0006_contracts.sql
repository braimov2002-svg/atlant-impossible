-- Contracts entered by hand. A receipt belongs to a contract by its contract
-- number, matched ignoring letter case (the workbook writes numbers freely).
CREATE TABLE contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL,
  number_lc TEXT NOT NULL UNIQUE,
  date TEXT NOT NULL,
  supplier_id INTEGER REFERENCES suppliers(id),
  object_id INTEGER REFERENCES objects(id),
  amount REAL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX receipts_contract ON receipts(contract_no);
CREATE TRIGGER rev_contracts_i AFTER INSERT ON contracts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'; END;
CREATE TRIGGER rev_contracts_u AFTER UPDATE ON contracts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'; END;
CREATE TRIGGER rev_contracts_d AFTER DELETE ON contracts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'rev'; END;
