-- Прораблар ҳар бир объект бўйича. Расход қилинганда шу рўйхатдан танланади.
CREATE TABLE object_foremen (
  object_id INTEGER NOT NULL REFERENCES objects(id),
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (object_id, name)
);
INSERT INTO object_foremen (object_id, name, note) SELECT id, 'Култураев Умид Элдор', '' FROM objects WHERE name_lc LIKE '%шерон%';
INSERT INTO object_foremen (object_id, name, note) SELECT id, 'Турсунбойлар', '' FROM objects WHERE name_lc LIKE '%шерон%';
INSERT INTO object_foremen (object_id, name, note) SELECT id, 'Батирбеков Боуржан', '' FROM objects WHERE name_lc LIKE '%балтон%';
INSERT INTO object_foremen (object_id, name, note) SELECT id, 'Темиров Шерзод', 'фақат металлар бўйича' FROM objects WHERE name_lc LIKE '%балтон%';
INSERT INTO object_foremen (object_id, name, note) SELECT id, 'Мирзаев Илхом', '' FROM objects WHERE name_lc LIKE '%кучлик%';
