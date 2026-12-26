ALTER TABLE alumni_consents ADD COLUMN recorded_by UUID REFERENCES admin_users(id);
CREATE OR REPLACE FUNCTION consent_context() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.source := coalesce(nullif(current_setting('app.consent_source', true),''), NEW.source);
  NEW.consent_version := nullif(current_setting('app.consent_version', true),'');
  NEW.wording := nullif(current_setting('app.consent_wording', true),'');
  NEW.recorded_by := nullif(current_setting('app.actor', true),'')::uuid;
  RETURN NEW;
END $$;
ALTER TABLE alumni_submissions ADD COLUMN biography TEXT, ADD COLUMN linkedin_url TEXT, ADD COLUMN higher_education TEXT;
UPDATE permissions SET description='View private student record (not email or phone)' WHERE code='alumni.contact.read';
