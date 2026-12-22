-- The start a draft was moved away from by itself: should that one open again, the draft goes back.
ALTER TABLE applications ADD COLUMN moved_from TEXT;

-- What a paper is about: the exam of a language certificate ('ielts'), or the line of the list it
-- was brought for ('12:bachelor-en:motivation:main'). Empty: not told, it counts wherever it fits.
ALTER TABLE documents ADD COLUMN about TEXT NOT NULL DEFAULT '';

-- "Has a colleague looked at a paper since?", asked by every open staff window twice a minute.
CREATE INDEX documents_reviewed ON documents(reviewed_at) WHERE reviewed_at IS NOT NULL;

-- 1: the devices of this person have not been woken for it yet.
ALTER TABLE notifications ADD COLUMN push INTEGER NOT NULL DEFAULT 0;
CREATE INDEX notifications_push ON notifications(user_id) WHERE push = 1;
