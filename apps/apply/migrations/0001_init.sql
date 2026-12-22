-- Atlant Apply: the whole database.
-- "sealed" columns hold AES-256-GCM text made with the FILE_KEY secret.
-- AUTOINCREMENT: the number of a deleted row never comes back, so a page or a download that is
-- still open cannot end up with somebody else's (documents take theirs from the clock).

CREATE TABLE users (
  id             INTEGER PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,                 -- lower case
  email_verified INTEGER NOT NULL DEFAULT 0,
  google_sub     TEXT UNIQUE,
  name           TEXT NOT NULL,
  find           TEXT NOT NULL DEFAULT '',             -- folded name and e-mail, for searching
  role           TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'staff', 'admin')),
  lang           TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz', 'ru', 'en')),
  pass_hash      TEXT,
  pass_salt      TEXT,
  active         INTEGER NOT NULL DEFAULT 1,
  consent_at     TEXT,
  consent_version TEXT,
  mail_on        INTEGER NOT NULL DEFAULT 1,
  manager_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  inbox          TEXT UNIQUE,                          -- name part of the student's mail address
  erased_at      TEXT,                                 -- personal data removed at the student's wish
  seen_at        TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX users_role ON users(role, id);
CREATE INDEX users_manager ON users(manager_id) WHERE manager_id IS NOT NULL;
CREATE INDEX users_erased ON users(id) WHERE erased_at IS NOT NULL;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  renewed_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Links and codes that work once.
CREATE TABLE one_time (
  token_hash TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('reset', 'verify', 'desktop')),
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL
);

-- How often something was tried, against guessing and flooding.
CREATE TABLE attempts (
  key   TEXT PRIMARY KEY,
  n     INTEGER NOT NULL,
  until TEXT NOT NULL
);

CREATE TABLE profiles (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  study      TEXT NOT NULL DEFAULT '{}',               -- school, uni, certs, goals
  private    TEXT,                                     -- sealed: person, family
  percent    INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Files are kept encrypted, in parts of 512 KB, here (as base64) or in R2.
CREATE TABLE files (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  parts       INTEGER NOT NULL,
  store       TEXT NOT NULL DEFAULT 'd1' CHECK (store IN ('d1', 'r2')),
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX files_user ON files(user_id);
CREATE TABLE file_parts (
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  seq     INTEGER NOT NULL,
  data    TEXT NOT NULL,
  PRIMARY KEY (file_id, seq)
);

-- One row per version of a document; the current one has replaced_by = NULL.
CREATE TABLE documents (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  part        TEXT NOT NULL DEFAULT 'main' CHECK (part IN ('main', 'apostille', 'translation')),
  lang        TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL DEFAULT '',
  file_id     INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'verified', 'rejected')),
  reason      TEXT NOT NULL DEFAULT '',
  expires_on  TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  replaced_by INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX documents_user ON documents(user_id, replaced_by);
CREATE INDEX documents_file ON documents(file_id);
CREATE INDEX documents_next ON documents(replaced_by) WHERE replaced_by IS NOT NULL;
CREATE INDEX documents_expiry ON documents(expires_on) WHERE expires_on IS NOT NULL AND replaced_by IS NULL;

CREATE TABLE universities (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  country    TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  data       TEXT NOT NULL,                            -- the catalog document (src/shared/catalog.ts)
  checked_at TEXT NOT NULL,
  edited_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- set: a new catalog file must not overwrite it
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE favorites (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  university_id INTEGER NOT NULL REFERENCES universities(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, university_id)
);

-- "My university is not in the list."
CREATE TABLE requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  country       TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  answer        TEXT NOT NULL DEFAULT '',
  university_id INTEGER REFERENCES universities(id) ON DELETE SET NULL,
  answered_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  answered_at   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX requests_status ON requests(status, id);
CREATE INDEX requests_user ON requests(user_id);

CREATE TABLE applications (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  university_id   INTEGER NOT NULL REFERENCES universities(id),
  program_code    TEXT NOT NULL,
  term            TEXT NOT NULL DEFAULT '',            -- 'YYYY-MM'
  major           TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
                    'draft', 'submitted', 'fix', 'preparing', 'sent', 'mailed', 'review', 'interview',
                    'waitlist', 'accepted', 'enrolled', 'declined', 'rejected', 'withdrawn')),
  staff_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  uni             TEXT NOT NULL,                       -- UniBrief as of the last send (or creation)
  program         TEXT NOT NULL,                       -- Program as of the last send (or creation)
  needs           TEXT,                                -- Need[]: the checklist as of the last send
  snapshot        TEXT,                                -- sealed: the profile as it was sent
  close_on        TEXT,
  close_sure      INTEGER NOT NULL DEFAULT 0,
  send_by         TEXT,
  check_due       TEXT,
  send_due        TEXT,
  expected_on     TEXT,
  interview_at    TEXT,                                -- UTC moment
  interview_place TEXT NOT NULL DEFAULT '',
  offer_until     TEXT,
  portal_url      TEXT NOT NULL DEFAULT '',
  portal_login    TEXT NOT NULL DEFAULT '',
  portal_secret   TEXT,                                -- sealed
  app_number      TEXT NOT NULL DEFAULT '',
  courier         TEXT NOT NULL DEFAULT '',
  tracking        TEXT NOT NULL DEFAULT '',
  student_note    TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  submitted_at    TEXT,
  sent_at         TEXT,
  decided_at      TEXT,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
-- The same programme and start once, unless the earlier try is closed.
CREATE UNIQUE INDEX applications_once ON applications(user_id, university_id, program_code, term)
  WHERE status NOT IN ('withdrawn', 'rejected', 'declined');
CREATE INDEX applications_user ON applications(user_id, updated_at);
CREATE INDEX applications_status ON applications(status, send_by);
CREATE INDEX applications_staff ON applications(staff_id, status);
CREATE INDEX applications_university ON applications(university_id, status);
CREATE INDEX applications_close ON applications(close_on, id) WHERE sent_at IS NULL;

-- Which document stands at which line of the checklist; replaced ones stay for the record.
CREATE TABLE application_docs (
  id             INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  key            TEXT NOT NULL,                        -- 'school_diploma:apostille'
  document_id    INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  added_at       TEXT NOT NULL DEFAULT (datetime('now')),
  replaced_at    TEXT
);
CREATE UNIQUE INDEX application_docs_now ON application_docs(application_id, key) WHERE replaced_at IS NULL;
CREATE INDEX application_docs_doc ON application_docs(document_id);

CREATE TABLE events (
  id             INTEGER PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- NULL: the system
  kind           TEXT NOT NULL CHECK (kind IN ('status', 'note', 'letter', 'edit')),
  status         TEXT,
  unusual        INTEGER NOT NULL DEFAULT 0,
  doc            TEXT,                                 -- the type of document it is about
  note           TEXT NOT NULL DEFAULT '',
  public         INTEGER NOT NULL DEFAULT 1,           -- whether the student sees the note
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX events_application ON events(application_id, id);

CREATE TABLE letters (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  source         TEXT NOT NULL CHECK (source IN ('mail', 'staff')),
  sender         TEXT NOT NULL DEFAULT '',
  subject        TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL DEFAULT '',             -- sealed
  suggested      TEXT,
  message_id     TEXT,                                 -- of the mail, so the same one is not stored twice
  handled_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at     TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX letters_user ON letters(user_id, id);
CREATE INDEX letters_application ON letters(application_id);
CREATE INDEX letters_open ON letters(user_id) WHERE handled_at IS NULL;
CREATE UNIQUE INDEX letters_message ON letters(user_id, message_id) WHERE message_id IS NOT NULL;
CREATE TABLE letter_files (
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  file_id   INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  PRIMARY KEY (letter_id, file_id)
);
CREATE INDEX letter_files_file ON letter_files(file_id);

-- One conversation per student.
CREATE TABLE messages (
  id             INTEGER PRIMARY KEY,
  student_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  staff          INTEGER NOT NULL,
  body           TEXT NOT NULL,
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  read_at        TEXT,                                 -- by the other side
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX messages_student ON messages(student_id, id);
-- "Anything unread for me?" is asked by every open window twice a minute: it must not read what the other side has not read.
CREATE INDEX messages_unread ON messages(staff, student_id) WHERE read_at IS NULL;

CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  params     TEXT NOT NULL DEFAULT '{}',
  link       TEXT NOT NULL DEFAULT '/',
  once       TEXT UNIQUE,                              -- set for reminders, so each is given once
  mail       INTEGER NOT NULL DEFAULT 0,               -- 0 no mail, 1 waiting, 2 sent, 3 failed
  mail_tries INTEGER NOT NULL DEFAULT 0,
  mail_next  TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX notifications_user ON notifications(user_id, id);
CREATE INDEX notifications_unread ON notifications(user_id) WHERE read_at IS NULL;
CREATE INDEX notifications_mail ON notifications(mail_next) WHERE mail = 1;

CREATE TABLE push_subs (
  endpoint   TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX push_subs_user ON push_subs(user_id);

-- Who of our staff opened or changed what about whom.
CREATE TABLE access_log (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  student_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  ref        TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX access_log_student ON access_log(student_id, id);

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,                            -- JSON
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
