-- «Директор» is a flag on a «Руководитель проекта» (boss) account: it may see every
-- section and approve or reject payments. Adding a column does not rebuild the users
-- table, so nothing that references users is touched.
ALTER TABLE users ADD COLUMN director INTEGER NOT NULL DEFAULT 0;
