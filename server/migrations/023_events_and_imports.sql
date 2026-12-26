-- Additive only: nothing is dropped or rewritten, and it is safe to run again.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS google_form_url TEXT, ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
ALTER TABLE import_jobs ADD COLUMN IF NOT EXISTS unchanged INT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS review INT NOT NULL DEFAULT 0;
-- Values as they were before an import changed them (encrypted), so an import can be undone.
CREATE TABLE IF NOT EXISTS import_changes (
  id BIGSERIAL PRIMARY KEY,
  job_id BIGINT NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  alumni_id UUID NOT NULL REFERENCES alumni(id) ON DELETE CASCADE,
  before BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS import_changes_job_idx ON import_changes(job_id);
