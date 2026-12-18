-- Diesel written in the Ombor app's subcontract warehouse comes here by itself:
-- each line becomes a receipt and an issue of the same litres. `src` names the
-- Ombor line ("sub:<id>"), so the link can update or remove what it wrote.
ALTER TABLE receipts ADD COLUMN src TEXT;
ALTER TABLE entries ADD COLUMN src TEXT;
CREATE UNIQUE INDEX receipts_src ON receipts(src) WHERE src IS NOT NULL;
CREATE UNIQUE INDEX entries_src ON entries(src) WHERE src IS NOT NULL;
INSERT INTO settings (key, value) VALUES ('ombor_synced_at', '0');
