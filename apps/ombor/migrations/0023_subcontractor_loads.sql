-- Загрузки из Excel: каждая загрузка помнится, чтобы её можно было отменить целиком.
CREATE TABLE subcontractor_loads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  object_id INTEGER NOT NULL REFERENCES subcontractor_objects(id),
  date TEXT NOT NULL,
  lines INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE subcontractor_movements ADD COLUMN load_id INTEGER REFERENCES subcontractor_loads(id);
