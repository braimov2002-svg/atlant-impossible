-- Atlant Construction — fuel and lubricants. Its own database, apart from Ombor.

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE, -- always stored lower-cased
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('mechanic','head','keeper','driver')),
  lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz','ru')),
  position TEXT NOT NULL DEFAULT '',
  contract TEXT NOT NULL DEFAULT '',
  perms TEXT NOT NULL DEFAULT '{}', -- per-person overrides of the role's rights: {"approve": false, ...}
  pass_hash TEXT,              -- NULL: an imported driver who cannot sign in yet
  pass_salt TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX users_name ON users(name_lc);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  renewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO settings (key, value) VALUES ('start_date', date('now')), ('refresh_minutes', '3'), ('gemini_key', '');

CREATE TABLE objects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_ru TEXT NOT NULL DEFAULT '',
  name_lc TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('fuel','oil','part')),
  unit TEXT NOT NULL DEFAULT 'л',
  active INTEGER NOT NULL DEFAULT 1
);
INSERT INTO products (name, name_ru, name_lc, kind, unit) VALUES
  ('Дизел ёқилғиси', 'Дизельное топливо', 'дизел ёқилғиси', 'fuel', 'л'),
  ('Мотор мойи', 'Моторное масло', 'мотор мойи', 'oil', 'л'),
  ('Гидравлика мойи', 'Гидравлическое масло', 'гидравлика мойи', 'oil', 'л'),
  ('Трансмиссия мойи', 'Трансмиссионное масло', 'трансмиссия мойи', 'oil', 'л');

CREATE TABLE machines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  plate TEXT NOT NULL DEFAULT '',
  meter TEXT NOT NULL DEFAULT 'hours' CHECK (meter IN ('hours','km')),
  norm REAL,                   -- litres per engine hour, or per 100 km
  start_meter REAL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE machine_drivers (
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (machine_id, user_id)
);

-- A driver's day (kind 'driver') or fuel given out by the warehouse (kind 'issue').
CREATE TABLE entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('driver','issue')),
  product_id INTEGER NOT NULL REFERENCES products(id),
  date TEXT NOT NULL,
  machine_id INTEGER REFERENCES machines(id),
  driver_id INTEGER REFERENCES users(id),
  recipient TEXT NOT NULL DEFAULT '',
  object_id INTEGER REFERENCES objects(id),
  meter_start REAL,
  meter_end REAL,
  hours REAL,
  qty REAL NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  reject_reason TEXT NOT NULL DEFAULT '',
  flagged INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);
CREATE INDEX entries_date ON entries(date);
CREATE INDEX entries_driver ON entries(driver_id, date);
CREATE INDEX entries_machine ON entries(machine_id, date);
CREATE INDEX entries_status ON entries(status);

CREATE TABLE receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  date TEXT NOT NULL,
  qty REAL NOT NULL,
  supplier TEXT NOT NULL DEFAULT '',
  price REAL,
  invoice TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX receipts_date ON receipts(date);
CREATE INDEX receipts_invoice ON receipts(invoice);

-- A stock count: someone measured the tank.
CREATE TABLE counts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  date TEXT NOT NULL,
  qty REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every change or removal after a record was saved: who, when, why, before and after.
CREATE TABLE corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL CHECK (target IN ('entry','receipt','count')),
  target_id INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('edit','delete')),
  changes TEXT NOT NULL,
  reason TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX corrections_target ON corrections(target, target_id);

-- Photos of a meter, a receipt or an invoice. Bytes in parts (a row holds at most 2 MB).
CREATE TABLE photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL CHECK (target IN ('entry','receipt')),
  target_id INTEGER NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX photos_target ON photos(target, target_id);
CREATE TABLE photo_parts (
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (photo_id, seq)
);
