-- What the lists read of an institution: its document without the notes (`briefOf` in src/shared/publish.ts), a third of
-- the whole. In a table of its own, because a row takes 2 MB and the whole document may already fill it.
CREATE TABLE briefs (
  institution_id INTEGER PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
  data           TEXT NOT NULL
);
-- Written together with the whole document; for those there are already the hourly job does it, and until then the lists read the whole.
UPDATE institutions SET data_rev = 0;
