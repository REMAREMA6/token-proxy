# GitHub automation service: plan and tracker

Status: Step 1 implementation is complete; live GitHub acceptance checks remain pending.
Written: 2026-12-09 from the owner's decisions.
Base branch: `main`.
Working branch: `plan/github-automation-service`.

Read `AGENTS.md` before making repository changes. Existing project rules still apply.

## 1. Purpose

Add GitHub automation as the first service built on the existing token proxy.

The token proxy is the shield around the real GitHub token. The owner creates the token and chooses its permissions. The proxy stores and uses that token; the AI agent does not receive it. GitHub itself enforces the permissions granted to the token.

The agent sends requests through the existing MCP entry point, `proxy_request`. For GitHub automation, the request body contains the `gh` arguments; the server interprets those arguments and runs the corresponding GitHub CLI (`gh`) command in a Docker execution environment. The command communicates with GitHub; Docker is only where the command runs. The intended end-state architecture is that every proxy request uses this command-execution pattern, rather than retaining HTTP forwarding as a separate request-handling path.

## 2. Fixed decisions and scope

- GitHub automation is the **first service**. It is the only service in scope for this plan.
- Keep `proxy_request` as the **sole MCP entry point**. Do not add another MCP tool.
- The agent makes requests to the proxy. It does not receive a terminal or directly handle the real GitHub token.
- The server runs the requested GitHub operation in the Docker environment.
- For GitHub automation, the request body carries the `gh` arguments that the server executes.
- The long-term architecture uses command execution for every proxy request; HTTP forwarding is not intended to remain a separate request-handling path in the final architecture.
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

Implemented on the working branch:

- A command execution path for GitHub CLI operations through the existing `proxy_request` MCP tool.
- Server-side interpretation of the request body as a JSON array of literal `gh` arguments.
- Execution of `gh` inside the existing Docker application container using the selected proxy's stored GitHub token.
- Server-side proxy-key validation, proxy on/off enforcement, token decryption, command execution, output redaction and request logging.

Still not implemented:

- A GitHub automation service page and its generated service-level `SKILL.md`.
- End-to-end testing with a fresh agent using the generated skill.
- Live GitHub acceptance tests using a dedicated test proxy/token.

The current application uses generic HTTP forwarding. That describes the starting point, not the intended end state. The architecture is to move requests to the command-execution pattern; HTTP forwarding must not remain as a separate request-handling path in the final architecture. GitHub is the first service being implemented in this plan. The transition must be handled as part of the implementation, without silently expanding the current service scope.

## 4. Build tracker

Progress is recorded here. Update the checkboxes and notes as work is completed. Do not mark a step complete until its test passes.

### Step 0 — Repository and implementation review

- [x] Review the current MCP route and understand the existing `proxy_request` request/response contract.
- [x] Review proxy lookup, token decryption and enabled/disabled behavior as currently implemented.
- [x] Review the Dockerfile and confirm the current container setup and GitHub CLI availability.
- [x] Identify the existing integration boundary for the planned command execution.
- [x] Record findings and any owner decisions needed before implementation.

**Acceptance:** Complete. The implementation map below is based on the current code. No application behavior was changed during this review.

#### Findings from the current code

1. **MCP entry point and contract — `app/api/mcp/route.js`.**
   - The route exposes exactly one tool, `proxy_request`.
   - Its current required inputs are `proxy_id`, `proxy_key`, `method` and `path`; `body` is optional.
   - The MCP handler validates the inputs, then makes an internal HTTP request to `/p/<proxy_id><path>` on this same application.
   - It returns a text content item containing the upstream HTTP status and response body. Non-text responses are summarized; output is capped at 60,000 characters.
   - The current tool schema is strict (`additionalProperties: false`) and currently supports HTTP proxy requests.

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

4. **Command execution integration boundary.**
   - The existing MCP entry point, `proxy_request`, is the sole agent-facing entry point and must remain so.
   - The current implementation of `proxy_request` handles HTTP proxy requests only. GitHub command execution does not exist yet.
   - The server-side command execution path must use the selected proxy's stored GitHub token; the agent must never receive that token or direct terminal access.
   - Owner decision: for GitHub automation, the request body contains the `gh` arguments that the server executes.
   - The precise body representation, validation rules and any necessary tool-schema adjustments are implementation details to work out while preserving the single `proxy_request` entry point. Do not invent additional MCP tools or unrelated interface changes.

5. **Existing tests and project commands.**
   - `package.json` currently defines `dev`, `build`, `start` and `lint`; it has no dedicated unit-test script.
   - The repository has a Playwright UI test at `tests/e2e/ui.spec.js`, with `playwright.config.js`.
   - The database schema is in `scripts/schema.sql`; token encryption is implemented in `lib/crypto.js`; proxy-key hashing and comparison are in `lib/proxykey.js`.

#### Owner decisions recorded

- The request body for GitHub automation carries the `gh` arguments for the server to execute.
- The intended end state is command execution for every proxy request; generic HTTP forwarding is not to remain as a separate path in the final architecture.

The exact body representation and validation are implementation details, not outstanding owner decisions. Keep `proxy_request` as the sole MCP entry point.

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

### Step 1 — Command runner (implementation complete; live verification pending)

- [x] Implement the server-side command runner in the existing application/container.
- [x] Resolve the selected GitHub proxy and use its stored token for the command.
- [x] Make the token available to the GitHub CLI process as `GH_TOKEN`.
- [x] Run GitHub CLI operations in the existing Docker execution environment.
- [x] Return the command result to the caller through the existing `proxy_request` response.
- [x] Replace the HTTP-forwarding handler with command execution; the proxy endpoint no longer forwards arbitrary HTTP requests.
- [x] Preserve proxy-key last-used tracking and request logging.

**Automated unit tests (6 passing):**
- [x] Pass each argument literally to `gh` without invoking a shell.
- [x] Supply only the required environment to the process, including `GH_TOKEN`.
- [x] Redact the token from returned output.
- [x] Reject token-printing commands, GitHub host/config overrides and CLI extensions.
- [x] Reject malformed argument arrays.

**Live GitHub acceptance tests (not yet run):**
- [ ] List repositories using `gh` through a real GitHub proxy.
- [ ] Read a repository file using `gh` through the proxy.
- [ ] Create and verify a disposable test branch.
- [ ] Confirm a token without the required GitHub permission cannot perform the corresponding operation.
- [ ] Confirm the proxy's existing off switch prevents command execution.

**Build verification:** GitHub Actions run #107 completed successfully on commit `ba826f0`: unit tests, lint, production build, Chromium installation, Playwright browser tests and screenshot validation all passed. After this run, the browser test was strengthened to exercise skill generation and download; a fresh CI run is required to verify that additional coverage.

**Acceptance:** Implementation is complete. Step 1 remains open until the live GitHub acceptance tests above pass with a dedicated test proxy/token.

### Step 2 — GitHub automation service and skill (implementation added; verification pending)

- [x] Add the GitHub automation service page at `/github`.
- [x] Add the service to the main navigation.
- [x] List only the signed-in user's proxies whose host is `api.github.com`.
- [x] Let the user select the GitHub proxy that the service will use.
- [x] Generate one service-level `SKILL.md` for the selected proxy.
- [x] Document the owner-approved `proxy_request` contract: `proxy_id`, `proxy_key`, and `body` as an array of literal `gh` arguments.
- [x] Include repository operations.
- [x] Include pull request operations and explicit merge/approval safeguards.
- [x] Include GitHub Actions operations and safeguards for rerun/cancel/dispatch actions.
- [x] Include Codespaces operations and safeguards for potentially costly or disruptive actions.
- [x] Explain exit codes, stdout/stderr, failures, and result reporting.
- [x] Issue a separate proxy key for the generated skill without revoking existing active keys.
- [x] Add unit tests for proxy binding, required skill sections, and the single MCP entry point.
- [x] Add a responsive browser test for the GitHub automation page.
- [ ] Exercise the Generate SKILL.md action in Playwright using isolated fixture data (added; waiting for a CI run on the updated commit).
- [ ] Verify the downloaded file name and inspect the downloaded skill content in Playwright (added; waiting for a CI run on the updated commit).
- [x] Run lint and production build successfully in CI run #107 on the earlier Step 2 commit.
- [x] Run the complete Playwright browser suite successfully in CI run #107 on the earlier Step 2 commit; that run verified the service page and selector across configured viewports.

**Implementation note:** Existing proxy keys are stored as hashes and cannot be retrieved. The service therefore issues a new dedicated key for the generated skill and leaves existing keys active. The generated key is included in the downloaded skill file and is not retrievable later.

**Acceptance:** Implementation is complete. The page is covered by a successful browser render test. The added end-to-end generate/download assertion still needs a CI run on the latest commit before the final automated acceptance can be marked complete. The file teaches the agent to use the existing `proxy_request` tool; it does not introduce another MCP tool.

### Step 3 — Deployed runtime verification (real account and token)

- [ ] Run the separate browser-based procedure in `developer-workspace/plans/github-runtime-verification.md`.
- [ ] Sign in to the deployed application with the owner's account.
- [ ] Create/select a GitHub proxy using a real GitHub token entered only in the application UI.
- [ ] Generate and inspect the service-level `SKILL.md`.
- [ ] Verify real-account GitHub read operations through `proxy_request`.
- [ ] Verify a disposable branch create/delete operation through the proxy.
- [ ] Verify GitHub token permission enforcement.
- [ ] Verify the proxy off switch and dedicated key revocation.
- [ ] Record sanitized results without recording any token or plaintext proxy key.

**Acceptance:** The deployed browser flow works against the real GitHub account and token, and all runtime security controls behave as expected. This step is intentionally reserved for the browser session with the owner's account; it is not a Claude end-to-end test.

### Step 4 — Documentation

- [x] Update `README.md` to describe the GitHub command proxy and automation service.
- [x] Document how users select their GitHub proxy and obtain the service skill.
- [x] Document the supported GitHub task categories and the single `proxy_request` contract.
- [x] Add a separate deployed runtime verification procedure.
- [x] Record implementation and automated verification status here.

**Acceptance:** Documentation accurately distinguishes automated fixture verification from real-account runtime verification.

## 5. Working rules

- Work on the dedicated branch `plan/github-automation-service` for this plan; do not implement this work directly on `main`.
- Keep each implementation step small and test it before moving to the next.
- Update this file as the source-of-truth tracker whenever progress changes.
- Do not silently expand the scope to other services.
- Do not add a second MCP tool; `proxy_request` remains the only entry point.
- Treat generic HTTP forwarding as current-state behavior, not a required final architecture. The intended end state is command execution for every proxy request.
- Do not make unapproved architecture or interface decisions on the owner's behalf.
- Ask the owner when a product or architecture decision is genuinely unresolved.

## 6. Current status

**Current phase:** Step 0 complete. Step 1 implementation complete; real-account acceptance checks deferred to Step 3. Step 2 implementation is complete; its original page-render browser test passed in CI run #107. A final CI run is still needed for the strengthened generate/download test and latest changes.

**Completed:** Repository review; command runner; request-body argument contract; server-side token use; command-only proxy route; six passing unit tests; GitHub automation page; proxy selection; dedicated skill-key issuance; service-level SKILL.md; README update; separate deployed runtime verification procedure.

**Current work:** Obtain a CI run for the latest commit so the new Playwright skill-generation/download test and final changes are verified. Real GitHub account/token tests are reserved for the deployed browser session described in `github-runtime-verification.md`.

**Next:** Confirm the final CI run passes, then proceed to deployed runtime verification in the browser. Never ask the owner to paste the real token or proxy key into chat.
