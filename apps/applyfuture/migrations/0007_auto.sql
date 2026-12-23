-- What a program has compared with the official page by itself: 1, and no name in checked_by. As soon as a person confirms the row it is 0.
ALTER TABLE accreditations ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE programs ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE intakes ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admission_requirements ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE language_routes ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tuition_fees ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scholarships ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE required_documents ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE country_visa_rules ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
