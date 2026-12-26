-- Applies the rental migrations 0040-0045 on remote, without 0036 (its users rebuild failed on FK checks).
-- Each is recorded in d1_migrations so a later 'migrations apply' does not run it again.

-- ===== 0040_rentals =====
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

INSERT INTO d1_migrations (name) VALUES ('0040_rentals.sql');

-- ===== 0041_rental_tools =====
-- Two kinds of rental lines: equipment (priced per hour) and tools (quantity × daily price per piece × days).
-- Tools also keep the supplier and the unit of measure (ком, шт).
ALTER TABLE rentals ADD COLUMN kind TEXT NOT NULL DEFAULT 'equipment';
ALTER TABLE rentals ADD COLUMN supplier TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN unit TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN quantity REAL NOT NULL DEFAULT 0;
ALTER TABLE rentals ADD COLUMN daily_price REAL NOT NULL DEFAULT 0;
ALTER TABLE rentals ADD COLUMN days REAL NOT NULL DEFAULT 0;

INSERT INTO d1_migrations (name) VALUES ('0041_rental_tools.sql');

-- ===== 0042_rental_object =====
-- Each rental line belongs to the object that uses the equipment or tool.
ALTER TABLE rentals ADD COLUMN object_id INTEGER REFERENCES objects(id);

INSERT INTO d1_migrations (name) VALUES ('0042_rental_object.sql');

-- ===== 0043_rental_issue =====
-- Internal issue of tools to employees: which brigade took it and who took it.
ALTER TABLE rentals ADD COLUMN brigade TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN taken_by TEXT NOT NULL DEFAULT '';

INSERT INTO d1_migrations (name) VALUES ('0043_rental_issue.sql');

-- ===== 0044_rental_photos =====
-- Photos attached to a rental line (equipment, tool or issue): kept in the row like journal photos.
CREATE TABLE rental_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rental_id INTEGER NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  key TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rental_photos_rental ON rental_photos(rental_id, id);

INSERT INTO d1_migrations (name) VALUES ('0044_rental_photos.sql');

-- ===== 0045_rental_returns =====
-- Partial returns of a tool line: how much came back and on which day.
CREATE TABLE rental_returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rental_id INTEGER NOT NULL REFERENCES rentals(id) ON DELETE CASCADE,
  quantity REAL NOT NULL,
  return_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rental_returns_rental ON rental_returns(rental_id, return_date);

INSERT INTO d1_migrations (name) VALUES ('0045_rental_returns.sql');
