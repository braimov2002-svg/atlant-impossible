-- A received small material the warehouse keeps out of the 15-day rule (it has not left the stock yet).
ALTER TABLE receipts ADD COLUMN hold INTEGER NOT NULL DEFAULT 0;
