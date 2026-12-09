# Token Proxy

Token Proxy keeps service credentials on the server and gives an AI agent a controlled way to use them. The first service implemented is **GitHub automation**.

Live application: https://token-proxy-wb30.onrender.com

## How it works

1. Sign in and create a proxy for GitHub using the upstream host `api.github.com`.
2. Enter your GitHub token in the proxy setup page. The application encrypts and stores it server-side.
3. Open **GitHub automation**, select the GitHub proxy, and generate its `SKILL.md`.
4. Give the downloaded skill file to the AI agent and connect the agent to `/api/mcp`.
5. The agent calls the single MCP tool, `proxy_request`. It sends the proxy id, the proxy key from the skill, and a JSON array of GitHub CLI arguments.
6. The server validates the proxy key and on/off switch, decrypts the stored token, and runs GitHub CLI (`gh`) inside the application container with the token supplied as `GH_TOKEN`.

The agent does not receive the real GitHub token and is not given terminal access. GitHub enforces the permissions granted to the token. The proxy's on/off switch and request logging continue to apply.

## GitHub automation service

The **GitHub automation** page (`/github`) lists only GitHub proxies owned by the signed-in user.

When a proxy is selected, the service issues a separate proxy key for the generated skill. The new key is stored as a hash; the plaintext key is included in the downloaded `SKILL.md` and is not retrievable later. Generating a service skill does not revoke the proxy's existing keys.

Keep the downloaded skill file private: it contains the proxy id and its dedicated proxy key. If the file is lost or exposed, revoke that key from the proxy's key-management page and generate a replacement skill.

The skill documents these operation groups:

- Repositories: list and inspect repositories, branches, files, and code search.
- Pull requests: list, inspect, diff, create, and check pull requests.
- GitHub Actions: list workflows and runs, inspect run details and logs, and perform authorized workflow actions.
- Codespaces: list, inspect, create, stop, and delete Codespaces.

The skill instructs agents to ask before consequential, destructive, externally visible, or potentially costly actions. The token's actual GitHub permissions remain the final authority.

## MCP interface

Configure the AI client with this endpoint:

```
https://token-proxy-wb30.onrender.com/api/mcp
```

There is one MCP tool: `proxy_request`.

Its arguments are:

| Argument | Meaning |
|---|---|
| `proxy_id` | The selected GitHub proxy id |
| `proxy_key` | The dedicated key embedded in the generated skill |
| `body` | An array of literal `gh` command arguments |

Example argument object:

```json
{
  "proxy_id": "YOUR_PROXY_ID",
  "proxy_key": "YOUR_PROXY_KEY",
  "body": ["repo", "list", "--limit", "5"]
}
```

Each item in `body` is one argument. Do not send a shell command string or shell syntax. The server executes `gh` without a shell and returns an exit code, stdout, and stderr. A non-zero exit code indicates failure.

The proxy endpoint accepts command requests at `/p/<proxy_id>`; it does not provide the previous generic HTTP-forwarding interface. The first command runner is deliberately restricted to GitHub.com proxies.

## Credential storage

| Value | Storage / handling |
|---|---|
| Real GitHub token | Encrypted server-side using AES-256-GCM envelope encryption |
| Proxy key | SHA-256 hash stored in the database; plaintext shown only when issued |
| Session | Signed, HTTP-only session cookie |

The GitHub token is passed to the `gh` child process through `GH_TOKEN`. The process runs with a restricted environment, a temporary configuration directory, no shell, a time limit, and output limits. Token text is redacted from captured command output.

## Runtime verification

Automated unit, lint, production-build, and Playwright checks run in GitHub Actions using isolated fixture data. They do not authenticate to a real GitHub account or prove that a real user's token has the required permissions.

The separate browser-based runtime verification procedure is documented in:

`developer-workspace/plans/github-runtime-verification.md`

That procedure is intended to be run against the deployed application with the owner's own signed-in account and a GitHub token entered through the application UI. Never paste a real token or proxy key into chat, source code, test fixtures, or CI logs.

## Development

Requirements: Node.js 22 and npm.

```bash
npm ci
cp .env.example .env.local
# Set DATABASE_URL, MASTER_KEY, and SESSION_SECRET in .env.local.
npm run dev
```

Useful scripts:

```bash
npm test
npm run lint
npm run build
```

The database schema is in `scripts/schema.sql`.

## Deployment

The application is deployed as a Docker web service on Render. The Docker runtime includes the GitHub CLI executable. Configure these environment variables in the Render service:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string |
| `MASTER_KEY` | Base64-encoded 32-byte key used to wrap encrypted token data keys |
| `SESSION_SECRET` | Secret used to sign session cookies |

Pushes to `main` trigger the deployment workflow configured for the Render service.

## Legacy

`legacy/` contains the earlier single-token vault implementation. It is not the current application path.
