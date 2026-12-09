-- New role «Главный механик» (mechanic). SQLite cannot change a CHECK constraint,
-- so the users table is rebuilt with the same columns and the extended role list.
-- Sessions are removed with the old table (they reference users with ON DELETE CASCADE),
-- so everyone signs in again once. Other tables keep their user ids.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE, -- always stored lower-cased
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','warehouse','supply','boss','foreman','master','mechanic')),
  lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz','ru')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

INSERT INTO users_new (id, login, name, role, lang, pass_hash, pass_salt, active, created_at, fails, locked_until)
  SELECT id, login, name, role, lang, pass_hash, pass_salt, active, created_at, fails, locked_until FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
