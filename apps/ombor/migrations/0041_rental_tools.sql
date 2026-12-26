-- Two kinds of rental lines: equipment (priced per hour) and tools (quantity × daily price per piece × days).
-- Tools also keep the supplier and the unit of measure (ком, шт).
ALTER TABLE rentals ADD COLUMN kind TEXT NOT NULL DEFAULT 'equipment';
ALTER TABLE rentals ADD COLUMN supplier TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN unit TEXT NOT NULL DEFAULT '';
ALTER TABLE rentals ADD COLUMN quantity REAL NOT NULL DEFAULT 0;
ALTER TABLE rentals ADD COLUMN daily_price REAL NOT NULL DEFAULT 0;
ALTER TABLE rentals ADD COLUMN days REAL NOT NULL DEFAULT 0;
