-- Internal issue of tools to employees: which brigade took it and who took it.
ALTER TABLE rentals ADD COLUMN brigade TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN taken_by TEXT NOT NULL DEFAULT '';
