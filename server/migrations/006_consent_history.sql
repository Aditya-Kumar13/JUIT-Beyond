CREATE TABLE alumni_consents (
  id BIGSERIAL PRIMARY KEY,
  alumni_id UUID NOT NULL REFERENCES alumni(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL DEFAULT 'public_profile',
  granted BOOLEAN NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE FUNCTION record_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.public_profile_consent) OR (TG_OP = 'UPDATE' AND NEW.public_profile_consent IS DISTINCT FROM OLD.public_profile_consent) THEN
    INSERT INTO alumni_consents(alumni_id,granted) VALUES(NEW.id,NEW.public_profile_consent);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER alumni_consent_history AFTER INSERT OR UPDATE ON alumni FOR EACH ROW EXECUTE FUNCTION record_consent();
