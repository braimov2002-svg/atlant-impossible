-- The name of the electronic incoming control journal of an object, when it differs from the object's name.
-- Balton's paper journal is kept under the name OOO BaltonTrading Asia; concrete deliveries are written into it.
ALTER TABLE objects ADD COLUMN journal_name TEXT NOT NULL DEFAULT '';
UPDATE objects SET journal_name = 'OOO BaltonTrading Asia' WHERE name = 'Балтон';
