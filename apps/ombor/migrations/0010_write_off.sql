-- A small material written off by hand, before its 15 days ran out: the date it was taken.
ALTER TABLE receipts ADD COLUMN written_off TEXT;
-- The receipt a hand-entered расход was made from, so deleting it gives the material back.
ALTER TABLE expenses ADD COLUMN receipt_id INTEGER REFERENCES receipts(id) ON DELETE SET NULL;
