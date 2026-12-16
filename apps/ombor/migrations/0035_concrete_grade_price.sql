-- Concrete price per m³ by grade (марка), with VAT included as the accountant enters it.
-- The amount of each delivery is computed from it (qty × price), so changing a price updates the account.
ALTER TABLE concrete_grades ADD COLUMN price REAL NOT NULL DEFAULT 0;
