-- Meal counts: how many people ate lunch and dinner on each day.
CREATE TABLE meals (
  day TEXT PRIMARY KEY,
  lunch INTEGER NOT NULL DEFAULT 0,
  dinner INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
