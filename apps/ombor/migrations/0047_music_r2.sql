-- Music can now live in an R2 bucket instead of the row: which storage holds it, and its size.
ALTER TABLE music ADD COLUMN storage TEXT NOT NULL DEFAULT 'db';
ALTER TABLE music ADD COLUMN size INTEGER NOT NULL DEFAULT 0;
