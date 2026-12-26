# JUIT Beyond — Implementation Specification

## Product principles
- Public profile data and private contact data are separate data-access paths.
- Public profile publication requires recorded consent and an approved/published state.
- New registrations and profile changes enter a review queue; they never overwrite official records directly.
- Super Admin alone manages admin accounts, role definitions and system-wide settings.
- Every privileged contact read, export, approval, rejection and administrative mutation is audited.

## Roles and permissions
Public visitors have no authenticated privileges. Admin capabilities are assigned through permissions, not hard-coded assumptions. Super Admin receives platform-management permissions. Enforce permissions server-side on every route and query.

## Workflows
### New registration
Public form -> validation -> email verification (to be implemented) -> pending submission -> admin duplicate review -> approve/reject -> approved data copied into official alumni record -> publication only when consent is true -> audit event.

### Profile update
Alumnus submits correction with a target profile and identity-verification evidence -> pending update -> admin compares proposed and current fields -> approve selected changes or reject with reason -> audit event.

### Excel import
Upload -> staging -> column mapping -> validation -> duplicate detection -> preview -> authorized confirmation -> transaction-based import -> reconciliation report -> audit event. Never auto-publish imported records.

## Public API contract
- `GET /api/v1/health`
- `GET /api/v1/public/alumni?q=&batch=&page=&limit=` returns only published, consented public fields.
- `POST /api/v1/public/submissions` creates a pending new-profile submission.
- Future: `POST /api/v1/public/profile-updates`, `GET /api/v1/public/maps/world`, `GET /api/v1/public/maps/india`, `GET /api/v1/public/stories`, `GET /api/v1/public/events`.

## Admin API contract to implement next
- `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`
- `GET/POST /api/v1/admin/alumni`, `GET/PATCH /api/v1/admin/alumni/:id`
- `GET/PATCH /api/v1/admin/alumni/:id/contact` guarded by `alumni.contact.read` / `alumni.contact.update`
- `GET /api/v1/admin/submissions`, `POST /api/v1/admin/submissions/:id/approve`, `POST /api/v1/admin/submissions/:id/reject`
- `POST /api/v1/admin/import/preview`, `POST /api/v1/admin/import/confirm`
- `GET /api/v1/admin/analytics`, `GET /api/v1/admin/audit-logs`
- Super Admin: `/api/v1/admin/users`, `/roles`, `/settings`.

## Map specification
- World map aggregates counts by country.
- India map aggregates counts by state and optionally city at an appropriate zoom level.
- Public map endpoints return aggregate counts only, never names, exact addresses, phone numbers or emails.
- Do not render a location marker for a very small cohort if it could identify an individual; use a configurable minimum aggregation threshold.
- Store normalized country/state codes where possible; do not rely only on free-text location strings.

## UI routes
- `/` homepage
- `/alumni` directory
- `/alumni/:slug` public profile
- `/batches/:year` batch archive
- `/stories`, `/stories/:slug`
- `/map` interactive map
- `/register` new alumni submission
- `/profile-update` profile correction request
- `/admin/login`
- `/admin` overview
- `/admin/alumni`, `/admin/alumni/:id`
- `/admin/submissions`
- `/admin/import`
- `/admin/contacts`
- `/admin/users`, `/admin/roles`, `/admin/audit-logs` (Super Admin permissions)

## Security acceptance criteria
- No public endpoint selects or serializes private contact fields.
- Contact API returns 401 without a session and 403 without permission.
- Session cookies are HttpOnly, Secure in production, SameSite=Lax or stricter; CSRF protection is added for cookie-authenticated mutations.
- Passwords use Argon2id or bcrypt with an appropriate work factor.
- Admin MFA is required or strongly recommended for Super Admin.
- Uploads are type/size checked, malware-scanned where available and processed from staging.
- Audit logs do not store plaintext passwords, session tokens or raw sensitive contact values.
- Database backups are encrypted and restore-tested.

## Known starter limitations
The starter repository includes a basic public UI, health endpoint, public alumni list, public new-profile submission endpoint and first schema migration. Authentication, email verification, encryption/decryption service, CSRF protection, admin review routes, spreadsheet staging/import, map endpoints, consent evidence and production monitoring remain implementation tasks. Do not deploy this starter as a finished production system.
