# Token Proxy

Token Proxy keeps your API tokens on the server and gives your agents controlled access through services.

A **token** is the credential you add. A **proxy** stores that token securely and can be switched on or off. A **service** connects a proxy to a list of allowed API hosts and gives an agent its own access key and instructions.

Live app: https://token-proxy-wb30.onrender.com

## The three things

### Token

Add a token with only a name and its value. You do not enter a host when adding it. The token is encrypted on the server and is never included in an agent's downloaded file or sent to the AI helper.

You can add multiple tokens. Each token has its own proxy and on/off switch.

### Proxy

The proxy keeps the real token and attaches it to requests on the server. It does not add permissions to the token: an agent can do only what the real token itself is allowed to do.

A proxy can be shared by more than one service. Switching a proxy off pauses access through every service using it. Deleting a service does not delete the proxy or its token.

### Service

A service is separate from a proxy. It has a name, a type (direct or automation), the proxy it uses, a list of allowed hosts, and two optional saved text fields.

- **Direct service:** instructions for an agent to reach one or more allowed API hosts.
- **Custom automation service:** works the same way, with your own task instructions.
- **Built-in GitHub automation:** a fixed product service for `api.github.com` that supports API and command requests.
- **Built-in Sanity automation:** a fixed product service for the global Sanity API and all valid project API hosts (`<project-id>.api.sanity.io`). No project ID is required at creation; the account-level token determines which projects and operations are accessible.
- **Built-in Cloudflare automation:** a fixed product service for `api.cloudflare.com` that supports API and command requests.
- **Built-in Oracle Cloud automation:** a fixed product service for Oracle Cloud Infrastructure APIs; regional API hosts match `*.oraclecloud.com`, and requests are signed with the saved OCI API key.
- **Built-in SSH automation:** a command-only service for one chosen SSH host, using a saved SSH key file under Add token → SSH key file.
- **Built-in Gemini automation:** an API-only fixed service for `generativelanguage.googleapis.com` that injects the saved key as `x-goog-api-key`.
- **Built-in Groq automation:** an API-only fixed service for `api.groq.com` that injects the saved key as `Authorization: Bearer`.
- **Built-in Kilo Code automation:** an API-only fixed service for `ai-gateway.kilo.ai` that injects the saved key as `Authorization: Bearer`.
- **Built-in InstaBox automation:** an API-only fixed service for `api.instabox.sh` that injects the saved key as `Authorization: Bearer` and adds the `Idempotency-Key` InstaBox requires.
- **Built-in NVIDIA automation:** an API-only fixed service for `integrate.api.nvidia.com` that injects the saved key as `Authorization: Bearer`.

GitHub, Sanity, Cloudflare and Oracle support API requests and command requests through the same `proxy_request` MCP tool; SSH supports command requests only. Sanity command requests use the installed `sanity` CLI and receive the saved token as `SANITY_AUTH_TOKEN`. Cloudflare command requests use the installed `wrangler` CLI and receive the saved token as `CLOUDFLARE_API_TOKEN`. GitHub and Oracle command requests use the installed `gh` and `oci` CLIs. Gemini, Groq, Kilo Code and NVIDIA are API-only and need no provider CLI. The command runner uses a fresh temporary directory for each request, so commands requiring local project files or persistent workspace state are not supported.

You can edit a service's name, proxy, allowed hosts and saved text later. Allowed hosts belong to the service, not the proxy. An agent cannot change the destination by changing the URL path, request headers or following a redirect. If two services share a proxy, each service is still limited to its own host list.

## Generate the agent's SKILL.md

Open a service and press **Generate**. The app creates a new key for that service and downloads a `SKILL.md` file. The file is generated for the download and is never stored by the app.

The file has three parts:

1. **Access instructions** — written by Token Proxy. It explains the service endpoint, the allowed hosts and how the agent authenticates. This part cannot be edited.
2. **Your instructions** — optional text you write about how the agent should use the token.
3. **Extra information** — optional additional details, such as addresses or context the agent needs.

The text in parts 2 and 3 is saved with the service, so you do not need to type it again when generating another file. The downloaded file itself is not saved.

### Service keys

Only a hash of each key is stored.

- Type who the file is for (Claude, OpenCode, a laptop) before pressing **Generate**. Each name gets its own key.
- Generating again with the same name replaces only that key. Other names keep working.
- The service page lists the active keys, when each was last used, and a **Revoke** button.
- The key appears in the downloaded file. Keep that file private.

The real API token is never in the `SKILL.md`. The service adds it to the upstream request on the server.

## Less repeating yourself

- **Test:** on a service page, sends one read-only request and says whether the provider accepted the token.
- **Replace token:** on a token's page. Services and keys stay as they are.
- **One file:** on the Services page, tick several services and download one `SKILL.md`.

## Connect instead of pasting (Connections page)

GitHub, Cloudflare, Vercel and Kilo can be connected by signing in; Google already could. Access is renewed automatically, and **Reconnect** keeps services and keys.

GitHub, Cloudflare and Vercel need you to register an app with them once. The Connections page lists the steps and shows the callback address for the site you are on; you paste the Client ID and secret there. They are saved encrypted in the database, so every address of the app shares them. Add each address's callback to the provider (Vercel allows only one). For Google, add `https://<your-site>/auth/google/callback` to the Google OAuth client.

These Connect flows are tested against a stand-in provider only, not yet against the real ones.

## The workspace helper

The helper icon opens a chat panel. Each account configures its own AI provider, model and API key under AI provider settings. Supported native providers are OpenAI, Anthropic, Google Gemini, OpenRouter and Kilo; other OpenAI-compatible services can use a custom HTTPS endpoint. The helper uses only the signed-in account encrypted key.

The helper is read-only. It cannot create, edit or delete proxies or services, and it never receives real tokens or keys.

## Request flow

The generated file gives the agent a service endpoint in this form:

```text
https://<your-site>/s/<service-id>/<allowed-host>/<api-path>
```

The agent sends the service key as a bearer credential. Token Proxy checks that the key belongs to the service, checks that the proxy is on, verifies the requested host against that service's allowlist, and then forwards the request with the real token attached.

The built-in GitHub automation uses the same service route, locked to `api.github.com`. Sanity, Cloudflare, Oracle and SSH use the same routes with their own template-specific host rules. API requests normally authenticate upstream with a Bearer token (Gemini uses `x-goog-api-key`, and Oracle requests are signed). Command requests execute the installed provider CLI with an executable name and separate argument array; they do not accept shell command strings.

The built-in Gemini, Groq, Kilo Code and NVIDIA automations are API-only services with fixed hosts (`generativelanguage.googleapis.com`, `api.groq.com`, `ai-gateway.kilo.ai`, `integrate.api.nvidia.com`). Token Proxy injects Gemini's saved key as `x-goog-api-key` and the other three as `Authorization: Bearer`. Their generated `SKILL.md` documents direct `/api/forward/...` requests and MCP `proxy_request` API mode. Command requests on `/s/...` are rejected for these four templates, and no provider CLI is needed.

### Large file transfers

For a large upload or download, call the direct API forwarding endpoint with the `x-token-proxy-transfer: stream` header. The proxy streams the request body to the provider and streams the provider response back; it does not save the file to local disk or buffer the complete file in memory. The default maximum is 1 GiB per file, and the default transfer timeout is 10 minutes. Both are configurable on the server with `TRANSFER_MAX_BYTES` and `TRANSFER_TIMEOUT_MS`; the hard caps are 1 GiB and 15 minutes. Unknown-length/chunked uploads are limited while streaming. Ordinary API requests retain their existing 1 MiB request-body limit.\n\nMCP supports binary uploads with `body_base64` (maximum 512 KiB per call). For binary downloads, `proxy_request` stages the response as a temporary file and returns a single-use download link that expires after 10 minutes; the file streams from the proxy when the link is opened and is deleted after use or expiry. The default maximum staged download is 1 GiB (`MCP_DOWNLOAD_MAX_BYTES`, hard-capped at 1 GiB). The link can be opened by the owner or any client that can reach the proxy; an agent sandbox without proxy network access must pass the link to the user. An explicit `range: "bytes=start-end"` remains available for providers that support HTTP Range. Direct HTTP streaming remains the preferred route for whole large files.

Provider limits remain lower than the generic proxy ceiling where applicable: standard Sanity Content Lake asset uploads are limited to a 100 MB request body and five minutes; Sanity's provider-managed `/from-url` ingestion is limited to a 50 MiB source and 300 seconds; Cloudflare's R2 REST object-upload endpoint is limited to 300 MB. Sanity asset CDN downloads are read-only and do not receive the Sanity API token. Sanity `/from-url` can fetch a public or preauthorized HTTPS source directly, without routing file bytes through the agent sandbox, but it is not a general cross-provider transfer coordinator. Cloudflare R2 support in this service is ordinary streaming object upload/download through the REST API only, subject to its 300 MB upload limit. R2 S3-compatible multipart/resumable transfer is explicitly out of scope; no separate R2 API token, S3 credential derivation, or SigV4 signing is required.


### Command requests that return files

Command requests still use the existing `/s/<service-id>/<host>` endpoint and the same `proxy_request` MCP tool. Set `return_files: true` to ask the runner to package its temporary working directory as a `.tar.gz` response after a successful command. The archive includes hidden files and `.git`, so commands such as `gh repo clone` can return a complete checkout. The command timeout is 10 minutes, command output remains limited to 512 KiB, and the compressed archive is limited to 512 MiB. The runtime image includes Git and tar.

Before packaging, the runner removes common CLI credential files and replaces the exact proxy token in workspace files (including Git configuration) with `[REDACTED]`. The archive is streamed to the direct HTTP caller. MCP stores the archive temporarily and returns a single-use link with a 10-minute expiry. Temporary command workspaces are deleted after packaging; archive files are deleted after the response finishes. Without `return_files: true`, command requests continue to return the normal JSON exit code/stdout/stderr response.

### Provider transfer coverage

The provider transfer acceptance test exercises all six directions (GitHub ↔ Sanity, GitHub ↔ Cloudflare R2, and Sanity ↔ Cloudflare R2) through both direct `POST /api/transfers` and MCP `proxy_request` with `mode: "transfer"`. It verifies transfer completion, byte counts, digests, and that MCP returns metadata rather than file bytes. GitHub release-download redirects are followed only for the allowlisted GitHub asset hosts; the GitHub credential is not forwarded to the redirected host.

### Provider-to-provider streaming transfers

Agents can request a server-side copy between two services they own without downloading the file into the agent sandbox. Send `POST /api/transfers` with JSON containing `source` and `destination` endpoint objects. Each endpoint contains its own `service_id`, `service_key`, exact `host`, and absolute API `path`; the destination may also set `method` to `POST` or `PUT` (defaults to `PUT`). The source is fetched with GET and its response body is streamed directly into the destination request. The proxy returns the transferred byte count and SHA-256 digest, but never returns file bytes or provider credentials.

Both services must be active and belong to the same owner. Each service key is independently validated, and each host must be in that service's allowlist or a narrowly defined built-in provider exception. GitHub binary-download redirects are followed only to approved HTTPS asset hosts and the GitHub credential is not forwarded to the signed URL. Sanity CDN is source-only/read-only. Sanity asset destinations use POST; Cloudflare R2 REST object destinations use PUT. Cloudflare R2 remains ordinary streaming only with its documented 300 MB upload limit.

The MCP `proxy_request` tool exposes the same workflow with `mode: "transfer"` and `source` / `destination` objects. It returns transfer metadata, not binary data. Transfers use the configured `TRANSFER_MAX_BYTES` and `TRANSFER_TIMEOUT_MS` bounds, do not use the proxy filesystem, and do not create persistent temporary state. SHA-256 is reported for the streamed source bytes; it is not claimed to be a destination-provider checksum unless that provider independently confirms it.

Example shape:

```json
{
  "source": {
    "service_id": "SOURCE-SERVICE-UUID",
    "service_key": "SOURCE-SERVICE-KEY",
    "host": "cdn.sanity.io",
    "path": "/files/PROJECT/DATASET/ASSET"
  },
  "destination": {
    "service_id": "DESTINATION-SERVICE-UUID",
    "service_key": "DESTINATION-SERVICE-KEY",
    "host": "api.cloudflare.com",
    "path": "/client/v4/accounts/ACCOUNT/r2/buckets/BUCKET/objects/OBJECT",
    "method": "PUT"
  }
}
```

## Security and storage

| Information | How it is handled |
|---|---|
| Real API token | Encrypted on the server with AES-256-GCM envelope encryption |
| Service key | Only a hash and display prefix are stored |
| Generated `SKILL.md` | Downloaded once; not stored by the app |
| Service instructions and extra information | Saved with the service |
| Request activity | Method, path, status and time; no request headers or bodies |

Other protections include owner-scoped management routes, host allowlisting, no unrestricted redirect following (only narrowly approved GitHub binary-download redirects are followed), token scrubbing from responses, request/response size limits, timeouts and rate limits. Existing legacy `/p/<proxy-id>/...` proxy links remain supported so previously issued files continue to work.

## Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string |
| `MASTER_KEY` | 32 random bytes, base64; wraps per-token and per-user AI provider encryption keys |
| `SESSION_SECRET` | Signs the httpOnly session cookie |
| `TRANSFER_MAX_BYTES` | Optional large-file streaming limit; defaults to 1 GiB and cannot exceed 1 GiB |\n| `TRANSFER_TIMEOUT_MS` | Optional large-file transfer timeout; defaults to 10 minutes and cannot exceed 15 minutes |\n| `MCP_DOWNLOAD_MAX_BYTES` | Optional maximum for staged MCP downloads; defaults to 1 GiB and cannot exceed 1 GiB |


Set production values in the hosting provider's environment settings. Never commit or log secret values.

## Develop

```bash
npm install
cp .env.example .env.local
# Fill in the required environment variables in .env.local.
npm run dev
```

The database schema is in `scripts/schema.sql`; additive migrations are in `scripts/migrations/`. The Render Docker container applies the idempotent migrations (`001_services.sql` through `011_convenience.sql`) in order at startup before Next.js starts. The runtime image includes the GitHub CLI, Sanity CLI and Cloudflare Wrangler CLI for those built-in automations; Gemini, Groq, Kilo Code and NVIDIA are API-only and need no provider CLI.

## Tests

GitHub Actions runs lint, production build, responsive browser tests, migration/legacy-route verification and isolated acceptance tests for token creation, service host restrictions, service-key rotation, GitHub automation, Sanity and Cloudflare automation, Gemini, Groq, Kilo Code and NVIDIA API automations, and isolated helper tests using synthetic credentials and mocked provider endpoints.

Use synthetic credentials and an isolated test database. Never run destructive tests against the production database or print real secrets.

## Deploy

The app runs on Render as a Docker web service. It needs three environment variables: `DATABASE_URL`, `MASTER_KEY` and `SESSION_SECRET`. The container applies migrations 001–011 before it starts.

### A second address on another Render account

1. In that account: **New → Blueprint**, pick this repository and the branch `deploy-2`. `render.yaml` asks only for the three values.
2. Use exactly the same `DATABASE_URL` and `MASTER_KEY` on both. Then both show the same accounts, tokens and services. A different `MASTER_KEY` cannot read the saved tokens.
3. Log in on each address (a login belongs to one domain).

`deploy-2` updates only when `main` is merged into it.

## Legacy route

The original proxy route at `/p/<proxy-id>/...` remains available for older proxy keys and previously distributed `SKILL.md` files. New agent access should be generated from a service so host restrictions and keys belong to that service.
