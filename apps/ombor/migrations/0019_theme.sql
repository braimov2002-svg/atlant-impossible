-- Each user's own colours for the system (JSON: {"bg","card","ink","accent"}); empty means the default look.
ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT '';
