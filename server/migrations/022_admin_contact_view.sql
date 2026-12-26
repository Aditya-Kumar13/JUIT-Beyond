INSERT INTO role_permissions SELECT r.id,p.id FROM roles r, permissions p WHERE r.name='admin' AND p.code IN ('contacts.email.read','contacts.phone.read') ON CONFLICT DO NOTHING;
