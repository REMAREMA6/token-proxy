# GitHub automation service: plan and tracker

Status: PLAN. No work for this service has been implemented yet.
Written: 2026-12-09 from the owner's decisions.
Base branch: `main`.
Working branch: `plan/github-automation-service`.

Read `AGENTS.md` before making repository changes. Existing project rules still apply.

## 1. Purpose

Add GitHub automation as the first service built on the existing token proxy.

The token proxy is the shield around the real GitHub token. The owner creates the token and chooses its permissions. The proxy stores and uses that token; the AI agent does not receive it. GitHub itself enforces the permissions granted to the token.

The agent sends requests through the existing MCP entry point, `proxy_request`. The server interprets each request as a command and runs the relevant GitHub CLI (`gh`) operation in a Docker execution environment. The command communicates with GitHub; Docker is only where the command runs.

## 2. Fixed decisions and scope

- GitHub automation is the **first service**. It is the only service in scope for this plan.
- Keep `proxy_request` as the **sole MCP entry point**. Do not add another MCP tool.
- The agent makes requests to the proxy. It does not receive a terminal or directly handle the real GitHub token.
- The server runs the requested GitHub operation in the Docker environment.
- The GitHub CLI (`gh`) is the command-line interface used for GitHub operations.
- The GitHub token is made available to the `gh` process through `GH_TOKEN`.
- The existing proxy key and proxy on/off switch remain as they are.
- The GitHub automation service page asks the user to select the GitHub proxy to use.
- The service generates one `SKILL.md` that teaches an agent how to use the service through `proxy_request`.
- The skill covers repository operations, pull requests, GitHub Actions and Codespaces, using `gh` commands.
- The skill file is the agent-facing guide. It is not the backend implementation itself.
- Future services (for example Inworld or Google Drive) are out of scope. They can be considered separately later.

## 3. Current starting point

The current `main` branch already contains:

- The token proxy application and per-proxy token storage.
- The per-proxy key and on/off controls.
- The generic MCP endpoint at `/api/mcp`.
- The single MCP tool, `proxy_request`, which accepts proxy details and an HTTP request.
- Generated per-proxy `SKILL.md` support.
- A Docker-based deployment on Render.

Not yet implemented for this plan:

- A command execution path for GitHub CLI operations.
- Server-side interpretation of GitHub automation requests as `gh` commands.
- Execution of those commands in the Docker environment using the selected proxy's GitHub token.
- A GitHub automation service page and its generated service-level `SKILL.md`.
- End-to-end testing with a fresh agent using the generated skill.

The existing generic HTTP proxy must continue to work. This plan adds the GitHub command workflow; it does not replace the proxy's existing API-forwarding behavior.

## 4. Build tracker

Progress is recorded here. Update the checkboxes and notes as work is completed. Do not mark a step complete until its test passes.

### Step 0 — Repository and implementation review

- [x] Review the current MCP route and understand the existing `proxy_request` request/response contract.
- [x] Review proxy lookup, token decryption and enabled/disabled behavior as currently implemented.
- [x] Review the Dockerfile and confirm the current container setup and GitHub CLI availability.
- [x] Identify the smallest integration point for command execution without changing the MCP tool surface.
- [x] Record findings and any owner decisions needed before implementation.

**Acceptance:** Complete. The implementation map below is based on the current code. No application behavior was changed during this review.

#### Findings from the current code

1. **MCP entry point and contract — `app/api/mcp/route.js`.**
   - The route exposes exactly one tool, `proxy_request`.
   - Its current required inputs are `proxy_id`, `proxy_key`, `method` and `path`; `body` is optional.
   - The MCP handler validates the inputs, then makes an internal HTTP request to `/p/<proxy_id><path>` on this same application.
   - It returns a text content item containing the upstream HTTP status and response body. Non-text responses are summarized; output is capped at 60,000 characters.
   - The current tool schema is strict (`additionalProperties: false`), so command-mode fields cannot be added without deliberately updating that schema and its dispatch logic.

2. **Proxy authentication, token and switch — `app/p/[id]/[[...rest]]/route.js`.**
   - The route looks up the proxy by id, validates the supplied proxy key against active hashed keys, then checks `is_active`.
   - It reads the encrypted token from `secrets`, decrypts it with `openToken` from `lib/crypto.js`, and uses it only in the server-side upstream request.
   - The proxy's stored host is used to construct the upstream URL. The incoming request cannot choose a different host.
   - The existing generic HTTP path therefore already owns the proxy-key validation, enabled/disabled check, token lookup and decryption. The MCP route itself does not read the database or decrypt tokens.

3. **Docker and GitHub CLI — `Dockerfile`.**
   - The Dockerfile already has a dedicated build stage that downloads and installs GitHub CLI version `2.106.1`.
   - The runtime image copies `/usr/local/bin/gh` from that stage, so `gh` is already present in the deployed runtime image definition.
   - The runtime image is based on Node 22 Bookworm slim. The application is built as a Next.js standalone image.
   - No current application code invokes `gh`, and no current code sets `GH_TOKEN`.

4. **Smallest integration point while retaining one MCP tool and generic HTTP proxying.**
   - Keep `proxy_request` as the sole MCP tool and extend its input contract with a clearly distinguished GitHub-command request mode.
   - Dispatch command-mode requests in the existing MCP route to a server-side GitHub automation handler. Requests in the existing HTTP shape continue through the current `callProxy` path unchanged.
   - Put shared proxy resolution/key validation/token decryption behind reusable server-side logic so the command handler uses the same selected proxy and stored token rather than receiving a token from the agent. The current implementation has this logic inline in the generic proxy route, so it is not yet reusable.
   - The GitHub handler should invoke the installed `gh` executable with `GH_TOKEN` in the child process environment and return its result through the existing MCP text response format. No shell/terminal capability is exposed to the agent.

5. **Existing tests and project commands.**
   - `package.json` currently defines `dev`, `build`, `start` and `lint`; it has no dedicated unit-test script.
   - The repository has a Playwright UI test at `tests/e2e/ui.spec.js`, with `playwright.config.js`.
   - The database schema is in `scripts/schema.sql`; token encryption is implemented in `lib/crypto.js`; proxy-key hashing and comparison are in `lib/proxykey.js`.

#### Owner decision to settle before Step 1

The plan fixes that GitHub requests are interpreted as commands, but the exact command-mode fields/shape sent through `proxy_request` are not yet specified. The smallest compatible direction is an optional, explicit GitHub-command payload on the existing tool; when absent, the existing HTTP method/path/body behavior remains unchanged. Confirm the request shape before implementation so the agent-facing skill and server dispatcher share one contract.

#### Files reviewed

- `AGENTS.md`
- `app/api/mcp/route.js`
- `app/p/[id]/[[...rest]]/route.js`
- `app/api/proxies/route.js`
- `app/api/proxies/[id]/route.js`
- `lib/db.js`
- `lib/crypto.js`
- `lib/proxykey.js`
- `lib/skill.js`
- `Dockerfile`
- `package.json`
- `scripts/schema.sql`
- `README.md`
- `tests/e2e/ui.spec.js`
- `playwright.config.js`

### Step 1 — Command runner

- [ ] Implement the server-side command runner in the existing application/container.
- [ ] Resolve the selected GitHub proxy and use its stored token for the command.
- [ ] Make the token available to the GitHub CLI process as `GH_TOKEN`.
- [ ] Run GitHub CLI operations in the Docker execution environment.
- [ ] Return the command result to the caller through the existing `proxy_request` response.
- [ ] Verify that ordinary HTTP proxy requests still work.

**Tests:**
- [ ] List repositories using `gh`.
- [ ] Read a repository file using `gh`.
- [ ] Create a test branch using `gh`.
- [ ] Confirm a token without the required GitHub permission cannot perform the corresponding operation.
- [ ] Confirm the proxy's existing off switch prevents use of that proxy.

**Acceptance:** The server can execute the initial GitHub CLI operations using the selected proxy, and results return through the existing MCP tool.

### Step 2 — GitHub automation service and skill

- [ ] Add the GitHub automation service page.
- [ ] Let the user select the GitHub proxy that the service will use.
- [ ] Generate one service-level `SKILL.md`.
- [ ] Document the request format the agent sends through `proxy_request`.
- [ ] Include repository operations.
- [ ] Include pull request operations.
- [ ] Include GitHub Actions operations.
- [ ] Include Codespaces operations.
- [ ] Explain expected responses and how the agent should report results.

**Acceptance:** The service page produces a complete skill file for the selected GitHub proxy. The file teaches the agent to use the existing `proxy_request` tool; it does not introduce another MCP tool.

### Step 3 — Fresh-agent end-to-end test

- [ ] Connect a fresh Claude session to the MCP endpoint.
- [ ] Provide the generated GitHub automation `SKILL.md`.
- [ ] Ask the agent to complete a repository task without additional hand-holding.
- [ ] Verify the agent uses `proxy_request` and does not need direct terminal access.
- [ ] Verify the requested changes occur on GitHub.
- [ ] Record the test scenario, outcome and any corrections in a report under `developer-workspace/reports/`.

**Acceptance:** A fresh agent can follow the skill and complete the agreed GitHub task through the proxy.

### Step 4 — Documentation

- [ ] Update `README.md` to describe the GitHub automation service and how it fits the existing proxy.
- [ ] Document how users select their GitHub proxy and obtain the service skill.
- [ ] Document the supported GitHub task categories.
- [ ] Record the completed implementation and test results here.

**Acceptance:** The README and this tracker accurately describe what is implemented and tested.

## 5. Working rules

- Work on the dedicated branch `plan/github-automation-service` for this plan; do not implement this work directly on `main`.
- Keep each implementation step small and test it before moving to the next.
- Update this file as the source-of-truth tracker whenever progress changes.
- Do not silently expand the scope to other services.
- Do not add a second MCP tool; `proxy_request` remains the only entry point.
- Preserve the existing generic proxy behavior.
- Ask the owner when a product or architecture decision is genuinely unresolved.

## 6. Current status

**Current phase:** Step 0 complete; Step 1 is ready to begin after the command request contract is confirmed.

**Completed:** Plan/tracker created; repository review completed and findings recorded above. No application code or runtime behavior was changed.

**In progress:** None.

**Next:** Confirm the command-mode request shape for the existing `proxy_request` tool, then implement Step 1 on this branch.

**Owner input needed:** Confirm the optional GitHub-command payload shape (or authorize the recommended explicit command-mode extension while preserving the existing HTTP request shape).
