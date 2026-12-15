-- Journal page photos are kept in D1 (like invoice photos), so no R2 bucket is needed.
-- The key column stays for compatibility and is left empty for new rows.
ALTER TABLE journal_photos ADD COLUMN data BLOB;
