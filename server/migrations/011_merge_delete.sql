INSERT INTO permissions(code,description) VALUES ('alumni.delete','Permanently delete archived alumni records'),('alumni.merge','Merge duplicate alumni records') ON CONFLICT DO NOTHING;
ALTER TABLE alumni ADD COLUMN merged_into UUID REFERENCES alumni(id) ON DELETE SET NULL;
CREATE TABLE alumni_slug_history (slug TEXT PRIMARY KEY, alumni_id UUID NOT NULL REFERENCES alumni(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE alumni_submissions DROP CONSTRAINT alumni_submissions_target_alumni_id_fkey, ADD CONSTRAINT alumni_submissions_target_alumni_id_fkey FOREIGN KEY (target_alumni_id) REFERENCES alumni(id) ON DELETE SET NULL;
