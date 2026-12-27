# Agent rules

These rules are permanent. They override convenience and speed.

## 1. Never delete real user data

- **NEVER** run `DELETE FROM users`, `TRUNCATE`, `DROP`, or any blanket destructive SQL.
- Clean up only rows **you created**, by explicit id or test email, e.g.
  `DELETE FROM users WHERE email = '<the test email you used>'`.
- **Never assume every row is test data.** Real people use this app. Their accounts,
  proxies and secrets must survive every test.
- For a clean test environment, use a separate Neon branch or database. **Never clean the
  production branch.**
- Before any destructive statement, run the matching `SELECT` first and confirm the rows
  are yours.

## 2. A deleted or missing user must be logged out

- If a session cookie points at a user row that no longer exists, clear the cookie and
  redirect to `/login`.
- Never leave a stale session looking signed in.
- Pages use `currentUser()` (verifies the row) and redirect to `/api/logout?next=/login`.
- API routes use `requireUser()` and return `401` after clearing the cookie.

## 3. Secrets

- Never log, print, or commit real tokens, proxy keys, `DATABASE_URL`, `MASTER_KEY`, or
  `SESSION_SECRET`.
- Secrets live in environment variables only.

## Stored app credentials

One exception to "secrets live in environment variables only": the OAuth client ID and secret a user enters on the Connections page are stored in the database, encrypted with `MASTER_KEY`, so every deployment shares them. They are never sent back to the browser.
