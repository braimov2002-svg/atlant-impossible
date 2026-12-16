-- Roles: the users table allowed only six roles. Rebuilt to accept the mechanic role (already in the app)
-- and the new ПТО role. Foreign keys to users are deferred while the table is replaced.
PRAGMA defer_foreign_keys = ON;
CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE, -- always stored lower-cased
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','warehouse','supply','boss','foreman','master','mechanic','pto')),
  lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz','ru')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  director INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL DEFAULT '',
  last_login_at TEXT,
  last_seen_at TEXT
);
INSERT INTO users_new (id, login, name, role, lang, pass_hash, pass_salt, active, created_at, fails, locked_until, director, theme, last_login_at, last_seen_at)
  SELECT id, login, name, role, lang, pass_hash, pass_salt, active, created_at, fails, locked_until, director, theme, last_login_at, last_seen_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
