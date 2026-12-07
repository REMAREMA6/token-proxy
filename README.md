# token proxy

A web app where a user uploads an API token and gets back:

1. a **proxy** — a URL that behaves like the real API, and
2. a **`SKILL.md`** file the user hands to any AI agent.

The proxy swaps in the real token on the server and forwards the request. **The agent
never sees the real token.** The user can switch a proxy off/on and regenerate its key at
any time; the real token is never touched.

Live: https://token-proxy-wb30.onrender.com

## How it works

- The user signs up, adds a token, and names its host (e.g. `api.github.com`).
- The token is encrypted with AES-256-GCM envelope encryption and stored in Neon Postgres.
- A proxy key (`px_live_…`) is generated and shown once. Only its SHA-256 hash is stored.
- The agent calls `https://token-proxy-wb30.onrender.com/p/<proxy_id>/<path>` with
  `Authorization: Bearer <proxy key>`. The proxy forwards to `https://<host>/<path>` with
  the real token attached, and returns the response.
- The proxy is **locked to one host**. Nothing the agent sends can change the target host.

## Storage

| Secret | Stored as |
|---|---|
| Real token | AES-256-GCM ciphertext, per-token data key wrapped by `MASTER_KEY` (env), proxy id as AAD |
| Proxy key | SHA-256 hash only; prefix shown for display |
| User password | bcrypt (cost 12) |

## Environment

| Var | What |
|---|---|
| `DATABASE_URL` | Neon pooled Postgres connection string |
| `MASTER_KEY` | 32 random bytes, base64 (wraps the per-token data keys) |
| `SESSION_SECRET` | random string, signs the httpOnly session cookie |

`.env*` is gitignored. Never commit these.

## Safety rules implemented

- Separate, revocable proxy key per proxy; regenerating revokes the old key instantly.
- Host is fixed at creation; path is appended to `https://<host>`, so host-override
  attempts cannot reach another host.
- No redirects followed (`redirect: "manual"`); redirects are returned as-is.
- The real token is scrubbed from any response body or `Location` header that echoes it.
- Request bodies capped at 10 MB; upstream timeout 30 s; rate limit 120 req/min per proxy.
- Request logs store method, path (no query), and status only — never headers or bodies.
- Cross-user access returns 404; management routes require a valid session.
- Database cold-start failures return `503` with `Retry-After` instead of hanging.

## Develop

```bash
npm install
cp .env.example .env.local   # fill in the three vars
npm run dev
```

Schema lives in `scripts/schema.sql`.

## Deploy

Hosted on Render as a Docker web service (free plan, Ohio). Push to `main`; the Dockerfile
builds the Next standalone image and Render redeploys automatically.

```bash
git push origin main
```

Set the three env vars on the Render service (`DATABASE_URL`, `MASTER_KEY`,
`SESSION_SECRET`). Point your own domain at the service if you want a shorter URL.

## MCP endpoint

`/api/mcp` lets an AI client that cannot reach this site directly (for example Claude in its
sandbox) use any of your proxies. Add `https://<your-site>/api/mcp` as a custom connector.

```
AI  ->  /api/mcp  ->  your proxy (/p/<proxy_id>/...)  ->  GitHub / Inworld / any service
```

- One tool: `proxy_request` with `proxy_id`, `proxy_key`, `method`, `path` and an optional
  `body`. The id and key come from the proxy's `SKILL.md`.
- The MCP only calls this site's own proxy. It knows nothing about the services behind it.
  The real token is still added by the proxy, and the proxy's key check, on/off switch,
  rate limit and request log all still apply.
- The proxy key is the only lock. There is no separate MCP password and no env vars to set.
- It always calls its own container (`127.0.0.1:$PORT`), never an address taken from request
  headers. `MCP_PROXY_BASE` can override that for testing.
- Replies are text only. Binary responses (audio, images) are not returned, and text over
  60,000 characters is cut.
- The generated `SKILL.md` explains this route to the AI.

## Legacy

`legacy/` holds the earlier single-token vault (plain HTML + one serverless function). The
new app supersedes it.
