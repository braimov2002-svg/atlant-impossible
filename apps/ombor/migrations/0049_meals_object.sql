-- Meal counts per object: one row per day and object. Rows without a known object keep object_id 0.
CREATE TABLE meals_new (
  day TEXT NOT NULL,
  object_id INTEGER NOT NULL DEFAULT 0,
  lunch INTEGER NOT NULL DEFAULT 0,
  dinner INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (day, object_id)
);
INSERT INTO meals_new (day, object_id, lunch, dinner, updated_at)
  SELECT day, 0, lunch, dinner, updated_at FROM meals;
DROP TABLE meals;
ALTER TABLE meals_new RENAME TO meals;
CREATE INDEX meals_object ON meals (object_id, day);
