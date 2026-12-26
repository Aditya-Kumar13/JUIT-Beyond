ALTER TABLE alumni ADD COLUMN industry TEXT;
CREATE INDEX alumni_map_idx ON alumni (lower(trim(country)), lower(trim(city))) WHERE status='published' AND public_profile_consent;
