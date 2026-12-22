-- ApplyFuture: the whole database.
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
  lang           TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('uz', 'ru', 'en')),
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

-- --- the catalog ---------------------------------------------------------------
-- What the official pages say, one fact in one row, each with its source, the day it was compared
-- with it and by whom. Students read `institutions.data`, put together from the confirmed rows
-- (src/shared/publish.ts). The columns are described in src/shared/facts.ts.

-- A country is added, opened or hidden by the admin, without new code.
CREATE TABLE countries (
  code            TEXT PRIMARY KEY CHECK (length(code) = 2),
  name_en         TEXT NOT NULL,
  name_uz         TEXT NOT NULL,
  name_ru         TEXT NOT NULL,
  currency        TEXT NOT NULL,
  time_zone       TEXT NOT NULL,                       -- of several the easternmost: a closing day ends there first
  wave            INTEGER NOT NULL DEFAULT 4,
  state           TEXT NOT NULL DEFAULT 'soon' CHECK (state IN ('soon', 'open', 'hidden')),
  list_name       TEXT NOT NULL DEFAULT '',            -- the official list of recognised institutions …
  list_url        TEXT NOT NULL DEFAULT '',
  list_count      INTEGER,                             -- … and how many are on it: "M of N have been entered"
  list_checked_at TEXT,
  list_checked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO countries (code, name_en, name_uz, name_ru, currency, time_zone, wave, state) VALUES
  ('KR', 'South Korea', 'Janubiy Koreya', 'Южная Корея', 'KRW', 'Asia/Seoul', 1, 'open'),
  ('DE', 'Germany', 'Germaniya', 'Германия', 'EUR', 'Europe/Berlin', 1, 'soon'),
  ('IT', 'Italy', 'Italiya', 'Италия', 'EUR', 'Europe/Rome', 1, 'soon'),
  ('CN', 'China', 'Xitoy', 'Китай', 'CNY', 'Asia/Shanghai', 2, 'soon'),
  ('JP', 'Japan', 'Yaponiya', 'Япония', 'JPY', 'Asia/Tokyo', 2, 'soon'),
  ('TR', 'Türkiye', 'Turkiya', 'Турция', 'TRY', 'Europe/Istanbul', 2, 'soon'),
  ('PL', 'Poland', 'Polsha', 'Польша', 'PLN', 'Europe/Warsaw', 2, 'soon'),
  ('HU', 'Hungary', 'Vengriya', 'Венгрия', 'HUF', 'Europe/Budapest', 2, 'soon'),
  ('US', 'United States', 'AQSH', 'США', 'USD', 'America/New_York', 3, 'soon'),
  ('CA', 'Canada', 'Kanada', 'Канада', 'CAD', 'America/St_Johns', 3, 'soon'),
  ('GB', 'United Kingdom', 'Buyuk Britaniya', 'Великобритания', 'GBP', 'Europe/London', 3, 'soon'),
  ('AU', 'Australia', 'Avstraliya', 'Австралия', 'AUD', 'Australia/Sydney', 3, 'soon'),
  ('FR', 'France', 'Fransiya', 'Франция', 'EUR', 'Europe/Paris', 3, 'soon'),
  ('SG', 'Singapore', 'Singapur', 'Сингапур', 'SGD', 'Asia/Singapore', 4, 'soon'),
  ('MY', 'Malaysia', 'Malayziya', 'Малайзия', 'MYR', 'Asia/Kuala_Lumpur', 4, 'soon'),
  ('AE', 'United Arab Emirates', 'BAA', 'ОАЭ', 'AED', 'Asia/Dubai', 4, 'soon'),
  ('ES', 'Spain', 'Ispaniya', 'Испания', 'EUR', 'Europe/Madrid', 4, 'soon'),
  ('NL', 'Netherlands', 'Niderlandiya', 'Нидерланды', 'EUR', 'Europe/Amsterdam', 4, 'soon'),
  ('AT', 'Austria', 'Avstriya', 'Австрия', 'EUR', 'Europe/Vienna', 4, 'soon'),
  ('CH', 'Switzerland', 'Shveytsariya', 'Швейцария', 'CHF', 'Europe/Zurich', 4, 'soon'),
  ('SE', 'Sweden', 'Shvetsiya', 'Швеция', 'SEK', 'Europe/Stockholm', 4, 'soon'),
  ('FI', 'Finland', 'Finlandiya', 'Финляндия', 'EUR', 'Europe/Helsinki', 4, 'soon'),
  ('IE', 'Ireland', 'Irlandiya', 'Ирландия', 'EUR', 'Europe/Dublin', 4, 'soon'),
  ('CZ', 'Czechia', 'Chexiya', 'Чехия', 'CZK', 'Europe/Prague', 4, 'soon'),
  ('NZ', 'New Zealand', 'Yangi Zelandiya', 'Новая Зеландия', 'NZD', 'Pacific/Auckland', 4, 'soon');
-- Those who asked to be told when a country opens.
CREATE TABLE country_watch (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country    TEXT NOT NULL REFERENCES countries(code) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, country)
);
CREATE INDEX country_watch_country ON country_watch(country);

CREATE TABLE institutions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT NOT NULL UNIQUE,
  country      TEXT NOT NULL REFERENCES countries(code),
  name         TEXT NOT NULL,
  name_local   TEXT NOT NULL DEFAULT '',
  city         TEXT NOT NULL DEFAULT '',
  kind         TEXT NOT NULL DEFAULT '' CHECK (kind IN ('', 'public', 'private')),
  type         TEXT NOT NULL DEFAULT 'university' CHECK (type IN ('university', 'institute', 'college', 'language_school')),
  website      TEXT NOT NULL DEFAULT '',
  aliases      TEXT NOT NULL DEFAULT '[]',             -- JSON: other spellings people type
  qs_rank      INTEGER,
  qs_url       TEXT,                                   -- the page of the ranking where one can look it up
  about        TEXT,                                   -- JSON, in three languages
  submit       TEXT NOT NULL DEFAULT 'portal' CHECK (submit IN ('api', 'cabinet', 'portal')),
  demo         INTEGER NOT NULL DEFAULT 0,             -- 1: made up for trying things out; every page says so
  state        TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'hidden')),
  active       INTEGER NOT NULL DEFAULT 0,             -- 1: students see it. Published, its country open, its recognition confirmed and not run out
  data         TEXT NOT NULL DEFAULT '{}',             -- what they see (University in src/shared/catalog.ts)
  rev          INTEGER NOT NULL DEFAULT 1,             -- grows with every change of a row below …
  data_rev     INTEGER NOT NULL DEFAULT 0,             -- … and this is the one `data` was put together from. (Growing old is no change: `data` tells the days.)
  checked_at   TEXT,                                   -- the oldest check among what they see
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT,
  published_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX institutions_country ON institutions(country, state);

-- The pages the facts are taken from. Only an official one can confirm anything.
CREATE TABLE sources (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER REFERENCES institutions(id) ON DELETE CASCADE,  -- null: about the country
  country        TEXT NOT NULL REFERENCES countries(code),
  url            TEXT NOT NULL,
  title          TEXT NOT NULL DEFAULT '',
  kind           TEXT NOT NULL DEFAULT 'official' CHECK (kind IN ('official', 'register', 'portal', 'other')),
  language       TEXT,
  seen_at        TEXT,                                 -- the day the draft was taken from it
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX sources_once ON sources(coalesce(institution_id, 0), country, url);

CREATE TABLE accreditations (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  body           TEXT NOT NULL,                        -- who recognises it
  number         TEXT,
  valid_from     TEXT,
  valid_until    TEXT,
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX accreditations_institution ON accreditations(institution_id);

-- Confirming a programme says two things: this row is right, and nothing the page asks for is missing below.
CREATE TABLE programs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  code           TEXT NOT NULL,
  level          TEXT,
  name           TEXT,                                 -- JSON, in three languages
  teach          TEXT,                                 -- JSON: languages
  fields         TEXT,                                 -- JSON
  majors         TEXT,                                 -- JSON
  months         INTEGER,
  method         TEXT,
  apply_url      TEXT,
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX programs_code ON programs(institution_id, code) WHERE replaces_id IS NULL;

-- Each hangs on a programme, and where it matters on one start and on one citizenship.
CREATE TABLE intakes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  opens          TEXT,
  closes         TEXT,
  docs_by        TEXT,                                 -- the papers themselves have to be there
  result_on      TEXT,
  starts_on      TEXT,
  rolling        INTEGER NOT NULL DEFAULT 0,
  soft           INTEGER NOT NULL DEFAULT 0,           -- the closing day is only recommended
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX intakes_program ON intakes(program_id);
CREATE TABLE admission_requirements (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  value          TEXT NOT NULL DEFAULT '{}',           -- JSON, by kind
  mandatory      INTEGER NOT NULL DEFAULT 1,
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX admission_requirements_program ON admission_requirements(program_id);
-- Any one of them is enough.
CREATE TABLE language_routes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  test           TEXT,
  min_total      REAL,
  sections       TEXT,                                 -- JSON: lowest scores of single parts
  language       TEXT,
  value          TEXT NOT NULL DEFAULT '{}',           -- JSON, by kind
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX language_routes_program ON language_routes(program_id);
CREATE TABLE tuition_fees (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  amount_min     REAL,
  amount_max     REAL,
  currency       TEXT,
  per            TEXT,
  year           INTEGER,
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX tuition_fees_program ON tuition_fees(program_id);
CREATE TABLE scholarships (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  name           TEXT,                                 -- JSON, in three languages
  covers         TEXT,
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX scholarships_program ON scholarships(program_id);
CREATE TABLE required_documents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id     INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  type           TEXT NOT NULL,
  required       INTEGER NOT NULL DEFAULT 1,
  apostille      TEXT,                                 -- 'yes', 'after' (once admitted)
  translate      TEXT,                                 -- JSON: any one of these languages
  original       TEXT,                                 -- by post: 'yes', 'after'
  later          INTEGER NOT NULL DEFAULT 0,
  direct         INTEGER NOT NULL DEFAULT 0,           -- whoever writes it sends it themselves
  term           TEXT NOT NULL DEFAULT '',             -- 'YYYY-MM': for this start only
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX required_documents_program ON required_documents(program_id);

-- What the country asks for to let a student in: no requirement of an institution, and shown apart from those.
CREATE TABLE country_visa_rules (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  country        TEXT NOT NULL REFERENCES countries(code) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  levels         TEXT,                                 -- JSON; empty: all
  amount         REAL,
  currency       TEXT,
  citizenship    TEXT NOT NULL DEFAULT '',             -- for citizens of this country only
  note           TEXT,                                 -- JSON, in three languages
  source_id      INTEGER REFERENCES sources(id),
  quote          TEXT NOT NULL DEFAULT '',             -- the words of the page
  said           INTEGER NOT NULL DEFAULT 1,           -- 0: the page says nothing about it
  state          TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'confirmed', 'unknown', 'outdated')),
  checked_at     TEXT,                                 -- the day a moderator compared it with the source …
  checked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  drafted_by     TEXT NOT NULL DEFAULT 'staff' CHECK (drafted_by IN ('ai', 'staff', 'institution')),
  replaces_id    INTEGER,                              -- the confirmed row this draft would take the place of
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX country_visa_rules_country ON country_visa_rules(country);

-- What waits for a moderator, or has grown old; and beside each row at most one draft that would take its place.
CREATE INDEX accreditations_state ON accreditations(state, checked_at);
CREATE UNIQUE INDEX accreditations_beside ON accreditations(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX programs_state ON programs(state, checked_at);
CREATE UNIQUE INDEX programs_beside ON programs(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX intakes_state ON intakes(state, checked_at);
CREATE UNIQUE INDEX intakes_beside ON intakes(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX admission_requirements_state ON admission_requirements(state, checked_at);
CREATE UNIQUE INDEX admission_requirements_beside ON admission_requirements(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX language_routes_state ON language_routes(state, checked_at);
CREATE UNIQUE INDEX language_routes_beside ON language_routes(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX tuition_fees_state ON tuition_fees(state, checked_at);
CREATE UNIQUE INDEX tuition_fees_beside ON tuition_fees(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX scholarships_state ON scholarships(state, checked_at);
CREATE UNIQUE INDEX scholarships_beside ON scholarships(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX required_documents_state ON required_documents(state, checked_at);
CREATE UNIQUE INDEX required_documents_beside ON required_documents(replaces_id) WHERE replaces_id IS NOT NULL;
CREATE INDEX country_visa_rules_state ON country_visa_rules(state, checked_at);
CREATE UNIQUE INDEX country_visa_rules_beside ON country_visa_rules(replaces_id) WHERE replaces_id IS NOT NULL;

-- Everything anybody did to it: who opened which page, what stood there before, what stands there now.
CREATE TABLE verification_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  at             TEXT NOT NULL DEFAULT (datetime('now')),
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  country        TEXT,
  institution_id INTEGER REFERENCES institutions(id) ON DELETE SET NULL,
  table_name     TEXT NOT NULL,
  row_id         INTEGER,
  action         TEXT NOT NULL CHECK (action IN ('open', 'create', 'edit', 'confirm', 'unknown', 'outdate', 'delete', 'publish', 'hide', 'import', 'answer')),
  source_id      INTEGER REFERENCES sources(id) ON DELETE SET NULL,
  before         TEXT,                                 -- JSON
  after          TEXT,                                 -- JSON
  note           TEXT NOT NULL DEFAULT ''
);
CREATE INDEX verification_log_institution ON verification_log(institution_id, id);
CREATE INDEX verification_log_open ON verification_log(user_id, source_id, at) WHERE action = 'open';

-- "Something is wrong here", from the students.
CREATE TABLE reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  program_code   TEXT NOT NULL DEFAULT '',
  part           TEXT NOT NULL DEFAULT 'other',
  text           TEXT NOT NULL,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  state          TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'fixed', 'right')),
  answer         TEXT NOT NULL DEFAULT '',
  answered_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  answered_at    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX reports_open ON reports(institution_id) WHERE state = 'open';

CREATE TABLE favorites (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  university_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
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
  university_id INTEGER REFERENCES institutions(id) ON DELETE SET NULL,
  answered_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  answered_at   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX requests_status ON requests(status, id);
CREATE INDEX requests_user ON requests(user_id);

CREATE TABLE applications (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  university_id   INTEGER NOT NULL REFERENCES institutions(id),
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
