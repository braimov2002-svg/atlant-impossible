-- Гемподрят: алоҳида склад. Фақат гемподрят ва суб-подрят ҳисобидан олинган материаллар.
CREATE TABLE contractors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE contractor_objects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contractor_id INTEGER NOT NULL REFERENCES contractors(id),
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE contractor_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  object_id INTEGER NOT NULL REFERENCES contractor_objects(id),
  kind TEXT NOT NULL CHECK (kind IN ('in', 'out')),
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL,
  unit TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),
  price REAL NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
