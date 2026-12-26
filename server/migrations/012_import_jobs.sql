ALTER TABLE import_jobs ALTER COLUMN completed_at DROP NOT NULL, ALTER COLUMN completed_at DROP DEFAULT, ALTER COLUMN added SET DEFAULT 0, ALTER COLUMN updated SET DEFAULT 0, ALTER COLUMN skipped SET DEFAULT '[]'::jsonb;
ALTER TABLE import_jobs
  ADD COLUMN status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('previewed','running','completed','failed')),
  ADD COLUMN file_hash TEXT, ADD COLUMN mapping JSONB, ADD COLUMN decisions JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN total_rows INT NOT NULL DEFAULT 0, ADD COLUMN progress_rows INT NOT NULL DEFAULT 0, ADD COLUMN failed_rows INT NOT NULL DEFAULT 0,
  ADD COLUMN report JSONB NOT NULL DEFAULT '[]', ADD COLUMN error TEXT,
  ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now(), ADD COLUMN started_at TIMESTAMPTZ;
UPDATE import_jobs SET created_at=completed_at;
