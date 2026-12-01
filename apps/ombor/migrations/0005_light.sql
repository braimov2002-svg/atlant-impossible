-- Keeps the system inside the database's free daily allowance.
--
-- 1. A change counter ("rev"): every write to the working tables bumps it.
--    The apps ask for this one number on their refresh timer and reload a
--    list only when it has moved, instead of re-reading everything.
-- 2. A small cache for totals that need a walk over a whole table (object
--    folders, journal totals): recomputed after a change, not on every view.
-- 3. Indexes that let a list read only the rows it shows.
CREATE INDEX requests_object_date ON requests(object_id, date, id);
CREATE INDEX requests_status ON requests(status);
CREATE INDEX receipts_object_date ON receipts(object_id, date, id);
-- rev counts every change; rev_data only changes to requests, receipts and
-- objects (the tables the cached totals are computed from).
INSERT OR IGNORE INTO settings (key, value) VALUES ('rev', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('rev_data', '0');
CREATE TABLE cache (key TEXT PRIMARY KEY, rev TEXT NOT NULL, made_at TEXT NOT NULL, value TEXT NOT NULL);

CREATE TRIGGER rev_requests_i AFTER INSERT ON requests BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_requests_u AFTER UPDATE ON requests BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_requests_d AFTER DELETE ON requests BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_request_items_i AFTER INSERT ON request_items BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_request_items_u AFTER UPDATE ON request_items BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_request_items_d AFTER DELETE ON request_items BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_payments_i AFTER INSERT ON payments BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_payments_u AFTER UPDATE ON payments BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_payments_d AFTER DELETE ON payments BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_receipts_i AFTER INSERT ON receipts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_receipts_u AFTER UPDATE ON receipts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_receipts_d AFTER DELETE ON receipts BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_files_i AFTER INSERT ON files BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_files_u AFTER UPDATE ON files BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_files_d AFTER DELETE ON files BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev'); END;
CREATE TRIGGER rev_objects_i AFTER INSERT ON objects BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_objects_u AFTER UPDATE ON objects BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_objects_d AFTER DELETE ON objects BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_suppliers_i AFTER INSERT ON suppliers BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_suppliers_u AFTER UPDATE ON suppliers BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
CREATE TRIGGER rev_suppliers_d AFTER DELETE ON suppliers BEGIN UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key IN ('rev', 'rev_data'); END;
