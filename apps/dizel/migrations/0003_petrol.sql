-- Petrol is kept apart from diesel: it is bought with fuel cards, not taken from the
-- warehouse tank. Each personal car has a monthly limit in litres (usually 200).
CREATE TABLE cars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,            -- make and model, e.g. "Cobalt"
  plate TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '', -- whose car it is
  card TEXT NOT NULL DEFAULT '',  -- fuel card number
  month_limit REAL NOT NULL DEFAULT 200,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- One fill-up with the card.
CREATE TABLE petrol (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  car_id INTEGER NOT NULL REFERENCES cars(id),
  date TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX petrol_car_date ON petrol(car_id, date);
