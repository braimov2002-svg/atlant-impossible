-- Расход (consumption) apart from приход (receipts).
--
-- 1. A receipt of a large material (арматура, гишт, …) is marked by hand:
--    its расход is entered by hand too. A small material is written off by
--    itself 15 days after it was received, so it needs no entry.
-- 2. Hand-entered расход rows live in their own table.
ALTER TABLE receipts ADD COLUMN large INTEGER NOT NULL DEFAULT 0;
CREATE INDEX receipts_small_date ON receipts(large, date, id);
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  object_id INTEGER REFERENCES objects(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX expenses_date ON expenses(date, id);
