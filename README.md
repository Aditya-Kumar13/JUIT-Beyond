# JUIT Beyond — starter repository

Sketchbook-inspired alumni discovery and management platform for Jaypee University of Information Technology.

## Stack
- React + Vite frontend
- Node.js + Express API
- PostgreSQL database
- REST API under `/api/v1`

## Requirements
- Node.js 20+
- PostgreSQL 14+

## Local setup

1. Create a PostgreSQL database named `juit_beyond`.
2. Copy `.env.example` to `.env` in the repository root and set `DATABASE_URL`, a random `SESSION_SECRET` of at least 32 characters, and a 64-character hex `CONTACT_ENCRYPTION_KEY` (generate with `openssl rand -hex 32`).
3. Install dependencies from the root:

   ```bash
   npm install
   ```

4. Run the initial migration:

   ```bash
   npm run db:migrate
   ```

5. Start frontend and API:

   ```bash
   npm run dev
   ```

Frontend: `http://localhost:5173`  
API health: `http://localhost:5000/api/v1/health`

## Important
This is an implementation starter, not a production-ready deployment. Admin authentication, private contact encryption service, consent verification, CSRF controls, admin review endpoints, import staging, map aggregation and automated tests must be completed before launch. Never put real alumni contact data into this starter until those protections are implemented.

## Initial Excel source
See `docs/excel-import-mapping.md`. The known A–K alumni sheet mapping is documented there. The workbook itself must be inspected before an import script is written.

## v20 (first increment): security and consent
- Submissions can only be approved after email verification.
- Neither approval nor Publish grants consent; publishing requires recorded consent (record it in Records).
- Consent changes are kept in `alumni_consents` (migration 006; history starts from this upgrade).
- Cross-origin writes are refused. `CLIENT_URL` must exactly match the address people use.
- Admin logins and failed logins are audited.
- Tests: `npm run db:migrate`, then `npm test -w server` against a disposable database.

Upgrading: back up the database, then run `npm run db:migrate`.

## Phases 2–4 (core)
Run `npm run db:migrate` (migration 007). Adds manual record creation, education/work/skill entries, biography, completeness, duplicate listing, column mapping, update mode, import history, filtered CSV export, batch index and fuller public profiles.

## Phases 5–7 (core)
Run `npm run db:migrate` (migration 008). Adds map filters and place search, more analytics, admin password reset, a registration on/off switch, system status, a database-aware health check, a skip link and focus outlines.
Backup and restore steps are in `docs/deployment.md`.

## Imports (v20)
Preview creates a job for the exact file (SHA-256). Confirm must re-send that same file, once, within an hour. The import runs in the background as one transaction, so a failure or restart changes nothing. Update mode fills only from non-blank cells, and email or phone are added only where a record has none. Files up to 5 MB and 20,000 rows. Run `npm run db:migrate` (migration 012).

## Maps and places (v20)
- **Places:** `server/src/db/geo.js` resolves city and country text from the bundled `country-state-city` dataset (250 countries, 36 Indian states and union territories, about 148,000 cities, mostly derived from the open countries-states-cities database; check its licence terms and keep the attribution). No lookups happen on the network. Common old or alternate names (Bangalore, Gurugram, Bombay, UK, UAE) are handled by a short alias list in the same file. If two Indian cities share a name, "City, State" in the city field picks the right one; otherwise the first listing is used.
- **State boundaries:** `client/public/india-states.geojson` is dissolved from district shapes (Census 2011 based, from the open `udit-001/india-maps-data` repository). **Before public launch, check that the outline matches the official Survey of India boundary.** Indian law requires official depiction, and you can replace the file with an approved one that has `st_nm` state names matching the 36 names in the test.
- **Privacy:** the map shows counts and city centres only, for published profiles with consent. Lists show public profile fields only.
- **Memory:** the place data uses about 200 MB. Use a host with at least 512 MB.
- **Industry** is a new field on alumni (migration 013), editable in Records and importable from an "Industry" column.

## Admin features added in this release
- **Contacts:** Alumni Records lists email and phone with copy buttons; the dashboard has Show email / Show phone on each record. Each needs its own permission (`contacts.email.read`, `contacts.phone.read`), enforced by the server.
- **Events:** category, venue, Google Form registration link (`https://forms.gle/…` or `https://docs.google.com/forms/…`), and a poster (JPG, PNG or WebP, up to 4 MB) with preview, replace and remove. Built-in sign-up is closed; earlier sign-ups remain under "Earlier sign-ups".
- **Import:** preview shows old and new values. See `docs/excel-import-mapping.md`.
- **Where they are:** a state-by-state directory below the map.
