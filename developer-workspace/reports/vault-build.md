# vault — build report

Built and deployed. Live at: https://vault-zeta-puce.vercel.app

## Agent key (give this to your agent, NOT the real token)
`vlt_ae8e9e0d6fee426ce1505ae701197ee6ffd67d04d9127110`

## What was built
- `index.html` — discovery page (lists the github token, how to call).
- `tokens.json` — machine-readable allowlist. github token → host api.github.com, paths /user/codespaces only, methods GET/POST/PATCH/DELETE.
- `api/use.js` — serverless function. Checks agent key, enforces method + path allowlist, attaches real token server-side, blocks cross-host redirects, strips any token from responses.
- `package.json`, `.gitignore`.

## Vercel env vars set (production)
- `TOKEN_GITHUB` = the GitHub token (server-side only, never in repo).
- `AGENT_KEY_CODESAPCE` = the agent key above.

## Verified live
- GET / → 200
- GET /tokens.json → correct, no values
- POST /api/use no key → 401
- POST /api/use real call GET /user/codespaces → 200 with real codespaces data (token works, scoped to codespaces)
- POST /api/use path /user/repos → 403 (blocked by allowlist)

## Example agent call
```
POST https://vault-zeta-puce.vercel.app/api/use
Authorization: Bearer vlt_ae8e9e0d6fee426ce1505ae701197ee6ffd67d04d9127110

{ "token": "github", "method": "GET", "path": "/user/codespaces" }
```

## SECURITY — do this now
The real GitHub token was pasted in plaintext chat. Rotate it:
GitHub → Settings → Developer settings → Personal access tokens → revoke the old one, create a new fine-grained token scoped to Codespaces only, then update the Vercel env var:
`vercel env rm TOKEN_GITHUB production` then re-add, and redeploy.

## Not done
- Not pushed to a GitHub repo (owner didn't ask; tokens aren't in code anyway).
- Rate limiting / call logging from the README "must have" list not added — add before heavy use.