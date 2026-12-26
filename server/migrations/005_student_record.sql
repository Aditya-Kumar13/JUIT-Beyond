ALTER TABLE alumni_contacts ADD COLUMN IF NOT EXISTS student_record BYTEA;
ALTER TABLE alumni_contacts ADD COLUMN IF NOT EXISTS reg_hash TEXT;
