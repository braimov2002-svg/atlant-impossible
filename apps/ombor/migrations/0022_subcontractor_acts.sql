-- Акт приёма-передачи: материалы, переданные субподрядчику с нашего склада.
-- Каждая позиция акта становится приходом на складе субподрядчика.
-- Расход (использование) субподрядчик вносит сам обычным путём.
CREATE TABLE subcontractor_acts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER NOT NULL,
  date TEXT NOT NULL,
  object_id INTEGER NOT NULL REFERENCES subcontractor_objects(id),
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE subcontractor_movements ADD COLUMN act_id INTEGER REFERENCES subcontractor_acts(id);
