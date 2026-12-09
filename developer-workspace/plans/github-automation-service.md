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

- [ ] Review the current MCP route and understand the existing `proxy_request` request/response contract.
- [ ] Review proxy lookup, token decryption and enabled/disabled behavior as currently implemented.
- [ ] Review the Dockerfile and confirm the current container setup and GitHub CLI availability.
- [ ] Identify the smallest integration point for command execution without changing the MCP tool surface.
- [ ] Record findings and any owner decisions needed before implementation.

**Acceptance:** A concise implementation map exists, based on the current code rather than assumptions. No application behavior has been changed.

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

**Current phase:** Step 0 — Repository and implementation review.

**Completed:** Plan and tracker created on the dedicated planning branch.

**In progress:** None.

**Next:** Review the current implementation and record the integration points before changing application code.

**Owner input needed:** None identified yet.
