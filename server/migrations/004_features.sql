ALTER TABLE alumni_submissions ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_url TEXT;
CREATE TABLE IF NOT EXISTS photos(id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mime TEXT NOT NULL, data BYTEA NOT NULL);
CREATE TABLE IF NOT EXISTS event_signups(post_id UUID REFERENCES posts(id) ON DELETE CASCADE, name TEXT NOT NULL, email_ciphertext BYTEA NOT NULL, email_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(post_id,email_hash));
