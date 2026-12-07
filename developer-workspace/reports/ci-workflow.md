# CI workflow — token-proxy

## Built
- `.github/workflows/ci.yml`: runs on push and PR to `main`.
  - Node 22, `npm ci`, `npm run lint`, `npm run build`.
  - Dummy `DATABASE_URL` / `MASTER_KEY` / `SESSION_SECRET` only — CI never touches a
    database or decrypts a real token.
  - `permissions: contents: read`, concurrency cancel-in-progress, 15-minute timeout.
- ESLint setup: `eslint.config.mjs`, `"lint": "eslint ."`, devDependencies `eslint`,
  `eslint-config-next@15.5.29`, `@eslint/eslintrc`.

## Verified
- Local: lint clean; production build passes with dummy env.
- GitHub Actions run `47399951721` (commit `c035042`): **success** in 50s —
  checkout, setup, install, lint, build all passed.
- First run also green; action majors updated to `checkout@v7` / `setup-node@v7` to
  clear the Node 20 deprecation annotation.

## Not covered
- The repo has no automated tests yet, so CI gates lint + build only.
- CI does not start the app or query the database; Render deploys it from `main`.
