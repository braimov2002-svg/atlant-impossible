-- Background music: one row. Either an audio file kept in the row, or an external audio URL.
CREATE TABLE music (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL DEFAULT '',
  data BLOB,
  url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO music (id) VALUES (1);
