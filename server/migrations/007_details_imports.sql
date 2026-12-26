CREATE TABLE alumni_details (
  id BIGSERIAL PRIMARY KEY,
  alumni_id UUID NOT NULL REFERENCES alumni(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('education','experience','skill','certification','achievement','link')),
  title TEXT NOT NULL, organisation TEXT, start_year SMALLINT, end_year SMALLINT
);
CREATE INDEX ON alumni_details(alumni_id);
CREATE TABLE import_jobs (
  id BIGSERIAL PRIMARY KEY, file_name TEXT NOT NULL, admin_id UUID REFERENCES admin_users(id), mode TEXT NOT NULL,
  added INT NOT NULL, updated INT NOT NULL, skipped JSONB NOT NULL, completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
