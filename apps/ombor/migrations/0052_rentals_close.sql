-- Closed rental months: lines and returns of a closed month change only as logged corrections with a reason.
CREATE TABLE rental_months (
  month TEXT PRIMARY KEY,
  closed_by TEXT NOT NULL,
  closed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE rental_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,
  rental_id INTEGER,
  action TEXT NOT NULL,
  old_data TEXT NOT NULL DEFAULT '',
  new_data TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  by_user TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rental_corrections_month ON rental_corrections (month);
