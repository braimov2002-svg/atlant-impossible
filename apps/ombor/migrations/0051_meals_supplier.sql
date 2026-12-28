-- Who supplied the meals of that day and object.
ALTER TABLE meals ADD COLUMN supplier TEXT NOT NULL DEFAULT '';
