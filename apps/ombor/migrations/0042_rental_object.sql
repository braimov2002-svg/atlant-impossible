-- Each rental line belongs to the object that uses the equipment or tool.
ALTER TABLE rentals ADD COLUMN object_id INTEGER REFERENCES objects(id);
