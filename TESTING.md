# v30 checks (local PostgreSQL)
Passed: client build; server tests 12/12; scripts/e2e.mjs 807/807; migrations on a fresh database; migration 016 re-applied at server start after removing its columns; public API routes return 200; anonymous Excel download returns 401; no horizontal overflow at 1366, 820 and 390 px (screenshots taken before a final map-filter CSS tweak).
Not tested: real email delivery, live map tiles and web fonts (no network), clicking every link, the mobile menu and lightbox, production hosting.
To do: university review of the Privacy and Terms text; set the support email; add real campus photographs.

## v31 maps
Passed in Chromium with seeded test data: homepage preview and link, World/India, search, all five filters, country/state/city selection from the panel, back levels, show more, empty and error/retry states, no sideways scroll at 820 and 390 px; server tests 12/12; build.
Not tested: live OpenStreetMap tiles (blocked, so boundaries and colour treatment are unseen), clicking markers or state shapes on the map, real phones. The last change (lower minimum zoom for phones) was only build-checked.

## Test commands
| Command | Needs | Covers |
|---|---|---|
| `npm run test:unit -w server` | Node only | matching, re-import scenario, link and image checks |
| `npm test -w client` | Node only | event dates and registration rules |
| `npm run test:ui -w client` | running app, `npx playwright install chromium` | UI behaviour and ten screen widths, with a mocked API |
| `npm run test:integration -w server` | **empty, disposable** PostgreSQL in `DATABASE_URL`, after `npm run db:migrate` | real API, database, permissions, import, events |

The UI tests mock the API, so they do not prove the server works; the integration tests do.
