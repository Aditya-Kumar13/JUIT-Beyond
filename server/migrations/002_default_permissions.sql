-- The ordinary admin role starts without access to private contacts.
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p WHERE r.name='admin' AND p.code IN ('alumni.read','alumni.update','submissions.read','submissions.review')
ON CONFLICT DO NOTHING;
