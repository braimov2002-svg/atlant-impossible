-- Гемподряд: акт приёма-передачи и загрузки из Excel (как у субподряда).
CREATE TABLE contractor_acts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER NOT NULL,
  date TEXT NOT NULL,
  object_id INTEGER NOT NULL REFERENCES contractor_objects(id),
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE contractor_movements ADD COLUMN act_id INTEGER REFERENCES contractor_acts(id);
CREATE TABLE contractor_loads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  object_id INTEGER NOT NULL REFERENCES contractor_objects(id),
  date TEXT NOT NULL,
  lines INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE contractor_movements ADD COLUMN load_id INTEGER REFERENCES contractor_loads(id);
