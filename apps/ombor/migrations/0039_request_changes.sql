-- Who changed which line of a request, and when.
-- item_id is null for the request header and for lines that were just added.
CREATE TABLE request_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL,
  item_id INTEGER,
  action TEXT NOT NULL CHECK (action IN ('add','edit','delete','receive')),
  name TEXT NOT NULL DEFAULT '',
  changes TEXT NOT NULL DEFAULT '{}',   -- JSON: { field: [before, after] }
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX request_changes_request ON request_changes(request_id, id);

-- Who entered each line and who last changed it (the full history is in request_changes).
ALTER TABLE request_items ADD COLUMN created_by INTEGER REFERENCES users(id);
ALTER TABLE request_items ADD COLUMN updated_by INTEGER REFERENCES users(id);
