-- Repairs databases where 020 was recorded before all of its columns existed.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS event_time TEXT NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS registration_enabled BOOLEAN NOT NULL DEFAULT TRUE;
