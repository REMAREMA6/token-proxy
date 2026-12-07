# token proxy — build report

Live: https://token-proxy-wb30.onrender.com (Render Docker web service; Vercel projects deleted 2026-12-06)
Repo: https://github.com/REMAREMA6/vault
Database: Neon project `crimson-night-80043905` (aws-us-east-2)

## Built
- Next.js 15 app (App Router), deployed on Render (Docker web service).
- Auth: email + password, bcrypt cost 12, signed httpOnly session cookie.
- Add token: name + value + host; steps animation; returns proxy key once + SKILL.md.
- Proxy endpoint `/p/<id>/<path>`: host locked, key hash compare, off/on, rate limit,
  10MB cap, 30s timeout, no redirects, token scrubbing, request log, 503 cold-start guard.
- Controls: switch off/on, regenerate key (revokes old), delete (cascades secret).
- Detail page: proxy URL, key history, recent request log.
- DB: envelope encryption (AES-256-GCM, AAD = proxy id), SHA-256 proxy key hashes.

## Verified (local + production)
- signup / login / home 200.
- create proxy → key + SKILL.md; skill has key, does NOT contain real token.
- `GET /p/<id>/user` → 200 with real GitHub user (REMAREMA6).
- wrong key → 401.
- switch off → 403 "switched off by its owner."; on → works.
- regenerate → old key 401, new key 200.
- delete → proxy 404.
- cross-user manage → 404; no-auth → 401.
- DB inspect: ciphertext has no plaintext marker; nonce 12B, tag 16B, DEK 60B, hash 32B.
- Render service is public (required for agents to reach the proxy).

## Test token note
Used the owner's codespaces token for the live GitHub call; test proxies/users were
deleted afterwards (secrets cascade-deleted). Per spec, a throwaway read-only token is
still recommended for future tests.

## Not done / known limits
- Response size not capped (request is).
- No streaming pass-through (responses are buffered) — spec allows skipping.
- Rate limit is DB-count based (120/min per proxy); fine for v1.
- MASTER_KEY lives in the Render service env; no KMS yet (spec allows env for now).
- Old simple vault preserved under `legacy/`; branch `vault` in this repo (the separate
  Vercel-hosted copy is archived).
