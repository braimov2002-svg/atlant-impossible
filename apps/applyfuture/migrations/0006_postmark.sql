-- The day for the papers is, at some institutions, the last one to post them and not the one they have to be there by.
ALTER TABLE intakes ADD COLUMN postmark INTEGER NOT NULL DEFAULT 0;
-- The documents say more now than they did (an interview still ahead, papers nobody could list): the hourly job puts them together anew.
UPDATE institutions SET data_rev = 0;
