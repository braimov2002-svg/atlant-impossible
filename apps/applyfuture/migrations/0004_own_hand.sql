-- Nobody signs in at a university for a student: what was kept for that goes for good, …
ALTER TABLE applications DROP COLUMN portal_url;
ALTER TABLE applications DROP COLUMN portal_login;
ALTER TABLE applications DROP COLUMN portal_secret;

-- … and so do the lines of the history and of the log that tell of it.
DELETE FROM events WHERE kind = 'edit' AND note != '' AND replace(replace(replace(replace(note, 'portal_url', ''), 'portal_login', ''), 'portal_secret', ''), ',', '') = '';
UPDATE events SET note = trim(replace(replace(replace(',' || note || ',', ',portal_url,', ','), ',portal_login,', ','), ',portal_secret,', ','), ',')
 WHERE kind = 'edit' AND note LIKE '%portal!_%' ESCAPE '!';
DELETE FROM access_log WHERE action = 'portal_password';

-- What the student submits by their own hand has no day of ours for it (senderOf in src/shared/status.ts).
UPDATE applications SET send_due = NULL WHERE coalesce(json_extract(uni, '$.submit'), 'portal') = 'portal';
