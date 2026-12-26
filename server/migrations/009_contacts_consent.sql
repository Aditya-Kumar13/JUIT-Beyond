INSERT INTO permissions(code,description) VALUES ('contacts.email.read','View private email'),('contacts.phone.read','View private phone'),('contacts.email.export','Export private email'),('contacts.phone.export','Export private phone') ON CONFLICT DO NOTHING;
-- Roles keep what they could already do.
INSERT INTO role_permissions SELECT rp.role_id,n.id FROM role_permissions rp JOIN permissions o ON o.id=rp.permission_id AND o.code='alumni.contact.read' JOIN permissions n ON n.code LIKE 'contacts.%.read' ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT a.role_id,n.id FROM role_permissions a JOIN permissions x ON x.id=a.permission_id AND x.code='alumni.export' JOIN role_permissions b ON b.role_id=a.role_id JOIN permissions y ON y.id=b.permission_id AND y.code='alumni.contact.read' JOIN permissions n ON n.code LIKE 'contacts.%.export' ON CONFLICT DO NOTHING;
ALTER TABLE alumni_consents ADD COLUMN source TEXT NOT NULL DEFAULT 'admin record or import', ADD COLUMN consent_version TEXT, ADD COLUMN wording TEXT;
CREATE FUNCTION consent_context() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.source := coalesce(nullif(current_setting('app.consent_source', true),''), NEW.source);
  NEW.consent_version := nullif(current_setting('app.consent_version', true),'');
  NEW.wording := nullif(current_setting('app.consent_wording', true),'');
  RETURN NEW;
END $$;
CREATE TRIGGER consent_context BEFORE INSERT ON alumni_consents FOR EACH ROW EXECUTE FUNCTION consent_context();
