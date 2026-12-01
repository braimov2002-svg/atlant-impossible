-- Settings the head of the warehouse controls for everyone,
-- e.g. how often the screens refresh themselves.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO settings (key, value) VALUES ('refresh_minutes', '3');
