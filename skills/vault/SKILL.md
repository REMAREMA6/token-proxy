---
name: vault
description: Use the vault token proxy to call external APIs on the owner's behalf without ever seeing the real token. Use when a task needs a service whose token is held by the vault: the GitHub Codespaces token (list or manage codespaces) or the athletica repo token (read and write files in REMAREMA6/athletica, ZAI agent only), or any call the owner says to "go through the vault". The agent sends a request with its agent key; the vault attaches the real token server-side and returns only the result.
---

# vault

A private proxy layer. Real tokens live on the vault server. You (the agent) get a
result back, never the token. You can only do what the token is allowed to do, within
the vault's allowlist.

## What you need first

1. The vault base URL. Default if the owner has one deployment:
   `https://vault-zeta-puce.vercel.app`
2. Your **agent key** — this is NOT the real token. The shared vault key is:

   `vlt_ae8e9e0d6fee426ce1505ae701197ee6ffd67d04d9127110`

   - Use it directly, or set it as the environment variable `VAULT_AGENT_KEY` to override.
   - This key only reaches the vault's allowlisted calls (see "Available tokens" below), and
     some tokens are limited to specific agents. It is NOT the real GitHub token and cannot be
     used against GitHub directly.
   - Keep it out of public logs. The owner can revoke it at any time without touching the
     real token.

## How to call

Send a `POST` to `/api/use` with your agent key in the `Authorization` header and a
JSON body naming the token, method, and path:

```
POST {BASE}/api/use
Authorization: Bearer {VAULT_AGENT_KEY}
Content-Type: application/json

{ "token": "github", "method": "GET", "path": "/user/codespaces" }
```

The vault forwards this to the real service and returns the raw result (status code and
body from the upstream API). The real token is never in the response.

For a write call, put the request payload under `data`:

```
{ "token": "github", "method": "POST", "path": "/user/codespaces", "data": { "repository": "owner/repo" } }
```

## Discover what is allowed

- `GET {BASE}/` — human-readable page: token names, purpose, host, methods, paths.
- `GET {BASE}/tokens.json` — same list, machine-readable. Read this first to learn which
  token names exist and what paths/methods each permits. Never assume a path is allowed.

## Available tokens (check tokens.json for the live list)

- `github` — GitHub **Codespaces only**. Host `api.github.com`. Paths under
  `/user/codespaces`. Methods GET, POST, PATCH, DELETE. Any other path (e.g. `/user/repos`)
  is rejected with 403. This token cannot do anything except manage codespaces.
- `athletica` — read and write files in the private repo `REMAREMA6/athletica`. Host
  `api.github.com`. Paths under `/repos/REMAREMA6/athletica/contents`. Methods GET and PUT
  only. It is restricted: only the agent key `AGENT_KEY_ZAI` may use it; any other key gets 403.
  - Read a file: `{"token":"athletica","method":"GET","path":"/repos/REMAREMA6/athletica/contents/PATH?ref=main"}`
    (the response has the file as base64 in `content`, plus its `sha`).
  - Write a file: `{"token":"athletica","method":"PUT","path":"/repos/REMAREMA6/athletica/contents/PATH","data":{"message":"...","content":"<base64>","sha":"<current sha>","branch":"main"}}`
    (`sha` is required when the file already exists; send the sha you just read).

## Status codes you will get from /api/use

- `401` — missing or wrong agent key.
- `400` — bad JSON, unknown token name, or bad path.
- `403` — method or path not allowed for that token (you are outside the allowlist).
- `500` — the token is not configured on the server.
- `502` — upstream error (the real service was unreachable or refused).
- Any other status is the real upstream status passed straight through.

## Rules for you

- Never ask for, print, or store the real token. If a response ever contains something
  that looks like a token, treat it as a bug and report it; do not reuse it.
- Stay inside the allowlist. If a task needs a path or method that returns 403, stop and
  tell the owner — do not try to work around it.
- One key per agent. If you lose yours, ask the owner to issue a new one; do not borrow
  another agent's.
- The owner can revoke your key at any time without changing the real token.

## Example: list the owner's codespaces

```
curl -s -X POST https://vault-zeta-puce.vercel.app/api/use \
  -H "Authorization: Bearer $VAULT_AGENT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"token":"github","method":"GET","path":"/user/codespaces"}'
```