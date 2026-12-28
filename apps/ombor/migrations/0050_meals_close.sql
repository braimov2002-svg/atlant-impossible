-- Closed months are locked; corrections after closing are logged with their reason.
CREATE TABLE meal_months (
  month TEXT PRIMARY KEY,
  closed_by TEXT NOT NULL,
  closed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE meal_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  object_id INTEGER NOT NULL,
  old_lunch INTEGER NOT NULL,
  old_dinner INTEGER NOT NULL,
  new_lunch INTEGER NOT NULL,
  new_dinner INTEGER NOT NULL,
  reason TEXT NOT NULL,
  by_user TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX meal_corrections_day ON meal_corrections (day);
