BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  short_name TEXT UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS alumni (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  graduation_year SMALLINT NOT NULL CHECK (graduation_year BETWEEN 1960 AND 2100),
  department_id UUID REFERENCES departments(id),
  city TEXT, country TEXT,
  designation TEXT, company TEXT,
  higher_education TEXT,
  linkedin_url TEXT,
  portfolio_url TEXT,
  profile_image_url TEXT,
  biography TEXT,
  public_profile_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  source_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alumni_public_search_idx ON alumni USING gin ((full_name || ' ' || coalesce(company,'') || ' ' || coalesce(designation,'')) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS alumni_year_idx ON alumni(graduation_year);
CREATE INDEX IF NOT EXISTS alumni_location_idx ON alumni(country,city);

-- Private contact data is isolated from the public alumni projection.
CREATE TABLE IF NOT EXISTS alumni_contacts (
  alumni_id UUID PRIMARY KEY REFERENCES alumni(id) ON DELETE CASCADE,
  email_ciphertext BYTEA,
  phone_ciphertext BYTEA,
  email_lookup_hash TEXT,
  phone_lookup_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alumni_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email_ciphertext BYTEA NOT NULL,
  email_lookup_hash TEXT NOT NULL,
  graduation_year SMALLINT NOT NULL CHECK (graduation_year BETWEEN 1960 AND 2100),
  department_id UUID REFERENCES departments(id),
  city TEXT, country TEXT, designation TEXT, company TEXT,
  public_profile_consent BOOLEAN NOT NULL DEFAULT FALSE,
  submission_type TEXT NOT NULL CHECK (submission_type IN ('new_profile','profile_update')),
  target_alumni_id UUID REFERENCES alumni(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','needs_information')),
  review_reason TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS submissions_status_idx ON alumni_submissions(status,created_at);

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT
);
CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_roles (
  admin_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY(admin_id,role_id)
);
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY(role_id,permission_id)
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id UUID REFERENCES admin_users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at DESC);

INSERT INTO roles(name,description) VALUES ('admin','Operational administrator'),('super_admin','Platform administrator') ON CONFLICT(name) DO NOTHING;
INSERT INTO permissions(code,description) VALUES
('alumni.read','Read alumni records'),('alumni.create','Create alumni records'),('alumni.update','Update alumni records'),('alumni.archive','Archive alumni records'),('alumni.contact.read','Read private alumni contact information'),('alumni.contact.update','Update private alumni contact information'),('alumni.import','Import alumni records'),('alumni.export','Export alumni records'),('submissions.read','Review submissions'),('submissions.review','Approve or reject submissions'),('events.manage','Manage events'),('stories.manage','Manage stories'),('admins.manage','Manage administrator accounts'),('roles.manage','Manage roles and permissions'),('settings.manage','Manage system settings'),('audit.read','Read audit logs') ON CONFLICT(code) DO NOTHING;
COMMIT;
