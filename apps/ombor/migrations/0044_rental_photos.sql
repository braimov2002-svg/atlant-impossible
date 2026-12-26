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
