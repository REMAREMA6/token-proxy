# GitHub runtime verification

Status: **Not run yet.** This is a separate, browser-based acceptance procedure for the deployed application. It is not part of the isolated GitHub Actions fixture tests.

## Purpose

Verify the complete feature using a real signed-in user account and a real GitHub token entered through the deployed Token Proxy interface.

This is the point at which the application is connected to an actual user's GitHub account. It must be tested in the browser against the deployed service, not by putting a real credential into this repository, a test fixture, a CI secret, or a chat message.

## Test environment

- Application: https://token-proxy-wb30.onrender.com
- Browser: current desktop browser, with a second pass at mobile width for the service page.
- Account: the owner’s own Token Proxy account.
- GitHub credential: a dedicated GitHub token created by the owner with only the permissions needed for the test.
- Test repository: preferably a disposable private repository owned by the account. Do not use a production repository for write tests.

## Credential handling

1. Sign in to Token Proxy in the browser.
2. Create a GitHub proxy using host `api.github.com`.
3. Enter the GitHub token directly into the application form.
4. Do not copy the token into ChatGPT, Claude, a source file, a terminal transcript, a test fixture, or a CI log.
5. Keep the generated `SKILL.md` private. It contains a dedicated proxy key.
6. If the skill file is exposed or lost, revoke its dedicated key in the proxy's key-management interface and generate a replacement.
7. The real GitHub token must remain stored only in the application's encrypted secret storage and be supplied server-side to the GitHub CLI process.

## Browser acceptance procedure

### A. Sign-in and proxy setup

- [ ] Sign in to the deployed application.
- [ ] Create a proxy with a descriptive name and upstream host `api.github.com`.
- [ ] Confirm the proxy appears in the dashboard.
- [ ] Confirm its enabled/disabled switch is available.
- [ ] Confirm the real token is not displayed again after creation.

### B. GitHub automation page and skill generation

- [ ] Open `/github`.
- [ ] Confirm only GitHub proxies belonging to the signed-in account are listed.
- [ ] Select the intended GitHub proxy.
- [ ] Generate the service `SKILL.md`.
- [ ] Download the file and inspect it locally.
- [ ] Confirm it contains the correct service URL, proxy id, and dedicated proxy key.
- [ ] Confirm it documents the existing `proxy_request` MCP tool and sends `body` as an array of literal `gh` arguments.
- [ ] Confirm it includes repository, pull request, Actions, and Codespaces guidance.
- [ ] Confirm generating the skill replaced only the GitHub automation key slot: a request with the previous GitHub automation key now fails with `401`, while the proxy's normal `SKILL.md` key still works.
- [ ] Confirm generating the skill did not revoke the proxy's normal `SKILL.md` key, and regenerating the normal key does not revoke the GitHub automation key.
- [ ] Confirm the downloaded skill is not publicly accessible from the application.

### C. Real GitHub read operations

Using the real GitHub proxy and its generated skill:

- [ ] Run `gh api user` through `proxy_request`; verify the returned login matches the intended GitHub account.
- [ ] Run `gh repo list --limit 5` (or the equivalent argument array) and verify the returned repositories belong to that account.
- [ ] Read a known file from the disposable test repository.
- [ ] Confirm the tool response reports the exit code and output correctly.

### D. Controlled write operation

- [ ] In the disposable repository, identify the current default-branch commit SHA.
- [ ] Create a uniquely named disposable branch through the proxy.
- [ ] Verify the branch appears in GitHub's browser UI.
- [ ] Delete the disposable branch after confirming it is safe to remove.
- [ ] Do not merge a pull request or modify production resources as part of this basic acceptance test.

### E. Permission enforcement

- [ ] Repeat a read operation with a token that has only the minimum read permissions required.
- [ ] Attempt one write operation that the restricted token is not allowed to perform.
- [ ] Confirm GitHub rejects the operation and the proxy reports the non-zero exit code and error.
- [ ] Do not interpret a successful read as proof that write permissions exist.

### F. Proxy controls and key handling

- [ ] Switch the GitHub proxy off in the browser.
- [ ] Attempt a harmless read through the generated skill.
- [ ] Confirm the proxy rejects the request before GitHub CLI execution.
- [ ] Switch the proxy back on.
- [ ] Revoke the generated skill key.
- [ ] Confirm requests using that key fail.
- [ ] Confirm the normal `SKILL.md` key remains active; revoking the GitHub automation key affects only `service:github`.

### G. Responsive browser pass

- [ ] Open the GitHub automation page at desktop width.
- [ ] Repeat at a narrow mobile width.
- [ ] Confirm the proxy selector, status, generation action, errors, and download action remain usable without horizontal overflow.

## Evidence to record

Record the following in a runtime test report without including credentials:

- Date and deployed application version/commit.
- Browser and viewport sizes.
- Proxy display name (do not include its key).
- GitHub account login used for the test.
- Repository name used for the disposable test.
- Each test case's pass/fail result.
- GitHub URLs or resource identifiers for the disposable branch, where useful.
- Sanitized error messages for expected permission-denied and proxy-disabled cases.
- Any issue that needs code changes.

Never include the real GitHub token or plaintext proxy key in the report.

## Completion criteria

Runtime verification is complete only when the deployed browser flow can create the GitHub proxy, generate and download the skill, perform the expected real-account read operations, perform and clean up the disposable branch operation, enforce token permissions, respect the proxy off switch, and reject a revoked key.

A successful GitHub Actions run is not a substitute for these checks. These tests are intentionally reserved for the deployed browser session with the owner's real account and token.
