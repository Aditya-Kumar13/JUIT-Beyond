# Deploy on Render
1. Push the project to a private GitHub repository (never commit `.env` or alumni files).
2. In Render choose New > Blueprint and select the repository.
3. Set `CLIENT_URL` to the site address and `CONTACT_ENCRYPTION_KEY` to 64 hex characters. Keep a safe copy of the key: without it, contacts cannot be read.
4. Create the first Super Admin from your computer, with `.env` holding the database's external URL and `DB_SSL=true`: `npm run create-admin -w server`.

# Backup and restore
    pg_dump "DATABASE_URL" -Fc -f juit-backup.dump
    pg_restore -d "NEW_DATABASE_URL" juit-backup.dump
Store backups privately, and keep the encryption key separately.

## Upgrading to this release
1. Back up: `pg_dump --format=custom "$DATABASE_URL" > before-upgrade.dump`. Keep `CONTACT_ENCRYPTION_KEY` unchanged, or stored contacts cannot be read.
2. Restore that backup into a scratch database and run the tests against a **second, empty** database (see TESTING.md).
3. Set the variables in `.env.example`. In production: `NODE_ENV=production`, `COOKIE_SECURE=true`, and `CLIENT_URL` exactly equal to the public address.
4. `npm install` (updates `package-lock.json` for the new `playwright` dev dependency; commit it), then `npm run build`.
5. `npm run db:migrate` (adds migration 023; additive only), then `npm start`.
6. Check `GET /api/v1/health`, sign in, open a nested address such as `/events` directly, upload a test poster and remove it.

Rollback: redeploy the previous code. Migration 023 only adds columns and a table, so the old code runs against it.
Posters are stored in PostgreSQL, so no file storage is needed. `server/data/registrations.xlsx` is rebuilt from the database.
