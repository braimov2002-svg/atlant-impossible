-- What the lists of the data desk tell of every institution. Counted whenever its document is put together, and once a
-- day (src/server/catalog.ts): else each look at the desk would read every fact there is.
ALTER TABLE institutions ADD COLUMN programs INTEGER NOT NULL DEFAULT 0;   -- programmes entered …
ALTER TABLE institutions ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0;  -- … and those whose own row a moderator has confirmed
ALTER TABLE institutions ADD COLUMN drafts INTEGER NOT NULL DEFAULT 0;     -- rows of facts that wait …
ALTER TABLE institutions ADD COLUMN checked INTEGER NOT NULL DEFAULT 0;    -- … that somebody has compared with their page …
ALTER TABLE institutions ADD COLUMN old INTEGER NOT NULL DEFAULT 0;        -- … and that are out of date, or will be within a month

-- The way to everything an institution has: programs_code leaves out the drafts beside a row.
CREATE INDEX programs_institution ON programs(institution_id);
-- What students see of a country, part by part; and whether anything of it has changed, without going over the documents.
CREATE INDEX institutions_shown ON institutions(country, name COLLATE NOCASE, id, rev, data_rev, updated_at) WHERE active = 1;
