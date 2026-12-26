-- Equipment and tools the office rents out or keeps on the ledger: name, price per hour,
-- the day the work started and the hours it ran. The amount is price × hours.
CREATE TABLE rentals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  hours REAL NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rentals_start ON rentals(start_date, id);
