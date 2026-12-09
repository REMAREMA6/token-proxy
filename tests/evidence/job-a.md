# Job A — migration and legacy compatibility test evidence

**Result:** PASS  
**GitHub Actions:** [Run #127](https://github.com/REMAREMA6/token-proxy/actions/runs/48301550257)  
**Commit tested:** `95db5e31cc4b913e6c2a99469f3a810b24f67604`  
**Database:** Disposable PostgreSQL 16 service container created for this Actions run. It was seeded with synthetic legacy-shaped users, proxies, encrypted-secret records, proxy keys, and request logs. No production database, production data, or production credentials were used.

## Commands executed

- `node scripts/test-services-migration.mjs`
- `node scripts/test-legacy-proxy-route.mjs`
- `npm run lint`
- `npm run build`
- `npx playwright test`

## Row counts

| Table | Before migration | After migration |
|---|---:|---:|
| users | 2 | 2 |
| proxies | 3 | 3 |
| secrets | 3 | 3 |
| proxy_keys | 5 | 5 |
| request_logs | 3 | 3 |
| services | Not present | 3 |
| service_hosts | Not present | 3 |
| service_keys | Not present | 0 |
| schema_migrations | Not present | 1 |

The test compares the full contents of every original legacy column before and after migration, not just the counts. The newly added nullable `request_logs.service_id` column is checked as a schema addition rather than mistaken for a change to an old row.

## Checks

1. **First migration:** PASS. All original row counts and original column values remained unchanged. Each of the three proxies with a host received exactly one Direct service with that same host.
2. **Second migration:** PASS. A full snapshot of all tables before and after the second run was identical.
3. **Rename/delete safety:** PASS. After renaming one migrated service and deleting another, another migration run did not recreate either service or attach a host to a different service.
4. **Hostless proxy:** PASS. Inserted a new proxy with `host = NULL` at the database level; the insert succeeded and no service was created for it.
5. **Legacy route:** PASS. The actual Next.js `/p/<proxy_id>/user` route accepted the legacy proxy key, decrypted the synthetic token, sent the request to the stored host, returned the expected upstream 401 for the deliberately invalid fixture token, redacted the token from the response, and wrote a request log.
6. **General CI:** PASS. Lint, production build, and 56 Playwright browser tests passed.

The 401 in check 5 is the expected response from the upstream API for a deliberately invalid synthetic token; it is not a proxy authentication failure.
