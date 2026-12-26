-- Partial returns of a tool line: how much came back and on which day.
CREATE TABLE rental_returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rental_id INTEGER NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  quantity REAL NOT NULL,
  return_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rental_returns_rental ON rental_returns(rental_id, return_date);
