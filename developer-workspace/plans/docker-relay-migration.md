# Docker relay plan: move token-proxy to Render and let an AI run commands in a Codespace

Status: PLAN. Nothing in this file is built yet. Written 2026-12-06 from a conversation with the owner (Victor).
Read `AGENTS.md` first. Its rules (never delete real user data, never log secrets) still apply to everything below.

## 1. The idea in plain words

We run **one Docker container** on Render. That container is our proxy. It does two jobs:

1. **Forward requests.** An AI (Claude, Manus, etc.) sends a request to the container. The container adds the real token on the server and sends the request on to the real service (Inworld, GitHub, anything). The AI never sees the real token. This is what `token-proxy` already does.
2. **Run commands in the user's GitHub Codespace.** The container has `gh` and `ssh` installed. It runs `gh codespace ssh --codespace NAME -- '<command>'` with the user's GitHub token. All real work (installing packages, text to speech, later video rendering) happens inside the Codespace, not in the container.

The container is only a **relay**. It must stay light so the Render free plan can carry it.

An **MCP endpoint** sits on the same container. It is how the AI (Claude) reaches both jobs, because Claude's own sandbox cannot reach our site directly. Claude connects to the MCP as a custom connector.

## 2. Why this design (what we learned)

- GitHub's REST API can create, start, stop and delete a Codespace. It has **no endpoint to run a command** inside one.
- Running a command inside a Codespace is done by `gh codespace ssh`. That is an SSH connection through GitHub's tunnel, not a normal web request. It needs the `gh` program **and** an `ssh` program on the machine that runs it.
- GitHub Actions can do this because an Actions runner is a full Linux machine with both programs installed. See the owner's file `athletica-codespace-actions` (the working workflow is there).
- Vercel serverless functions are a stripped-down environment. Whether `ssh` exists there was never confirmed. We stop depending on that and use Docker, where we install exactly what we need.
- A branch `test/vercel-ssh-check` has a temporary `/api/diag` page for that check. It is no longer needed. Delete the branch. Never merge it to `main`.

## 3. Who puts in which token (product flow)

Everyone who uses the product brings their **own** tokens. We cannot scale on our account, because every GitHub account has its own Codespaces quota.

- **Token 1, required: a GitHub token that can create a Codespace and use `gh codespace ssh`.** The owner's working choice is a classic PAT with the `codespace` scope only (tested 2026-12-03, see the Actions file). One token that can do everything is preferred over two. Confirm in testing that this one token covers both create and ssh.
- **Token 2, optional and per service:** any service token the user wants proxied (for example Inworld for text to speech). Same flow as today: user adds it, gets a proxy and a `SKILL.md`.

Storage: the GitHub token is stored exactly like any other token (AES-256-GCM envelope encryption, `MASTER_KEY` from env). It is decrypted in memory only, for the length of one command, and passed to `gh` through the `GH_TOKEN` environment variable. Never put it on a command line, in a log, or in an error message.

## 4. How a text-to-speech job would run

1. The user adds a GitHub token and an Inworld token, and downloads the `SKILL.md`.
2. The user gives the `SKILL.md` to Claude and connects the MCP.
3. Claude can test a voice with a short sample by calling Inworld through the Inworld proxy (small result, fine to return in chat).
4. For the real job, Claude asks the relay to run commands in the Codespace. The Codespace calls Inworld **through the proxy** (so the real Inworld token is never stored in the Codespace), makes the audio, and saves the result.
5. The result gets back to Claude through a private GitHub repo (the Codespace commits it, Claude pulls it from GitHub and hands the file to the user). Big audio must not travel back through MCP replies.

## 5. Facts to respect from the Actions file

- Create a Codespace with the numeric `repository_id` and a JSON body (`POST user/codespaces`). Do **not** use `gh codespace create --repo owner/name`: without the `repo` scope it fails with a 404.
- Creating with the default `GITHUB_TOKEN` does not work.
- Machine name `basicLinux32gb` is valid (2 cores, 8 GB). `basicLinux32` is invalid. Omit `machine` for the default.
- Set `idle_timeout_minutes` and `retention_period_minutes` so Codespaces do not burn quota.
- Delete what you create. Use `GH_TOKEN`, not `GITHUB_TOKEN`, for anything Codespace.

## 6. What to build (in this order)

1. **Dockerfile.** Node base image for the Next.js app, plus `gh` and `openssh-client`. Keep the image small.
2. **Run the existing app in that container on Render** (Docker web service). Env vars: `DATABASE_URL` (Neon stays where it is), `MASTER_KEY`, `SESSION_SECRET`. Keep Vercel running until Render is verified. Then close Vercel.
3. **Rework the MCP (`app/api/mcp/route.js`).** Today it is hard-wired to one proxy through env vars (`MCP_PROXY_ID`, `MCP_PROXY_KEY`). Change it so one MCP works for any proxy: the tool takes `proxy_id` and `proxy_key` (both come from the user's `SKILL.md`). The proxy key is the lock. Keep write methods available, since text to speech needs POST. Reconsider whether `MCP_SECRET` is still needed.
4. **Add a Codespace tool to the MCP** (proposal: `codespace_run`). It looks up the caller's stored GitHub token, starts the Codespace if needed, and runs `gh codespace ssh`. The MCP must prove who the caller is before it runs anything. This tool is a remote shell on the user's Codespace, so treat the lock as security-critical.
5. **Long jobs.** A single web request cannot wait for hours. A text-to-speech run took 1 to 2 hours on Actions with Piper. Run long work in the background inside the Codespace (for example `nohup ... &`), return a job id at once, and add a status call that Claude can poll.
6. **Update the generated `SKILL.md`** (`lib/skill.js`) so it also explains how to reach the proxy and the Codespace through the MCP.
7. **Test small first:** a short Inworld sample, then a short job in a Codespace.

## 7. Limits and risks to keep in mind

- **Render free plan:** a free web service spins down after 15 minutes without traffic and takes about a minute to wake. It has 750 free instance hours per month. Render's free page did not state RAM/CPU or whether Docker is allowed on the free plan. Check that before migrating. The owner believes the CPU and memory are small, which is fine for a relay.
- **GitHub Codespaces free quota:** personal Free accounts get 120 compute hours and 15 GB of storage per month. Bigger machines use the quota faster (the multiplier equals the core count). When the quota runs out, billable Codespaces cannot be created or resumed.
- **Security:** the command tool must have its own authentication, per-user isolation (a user can only ever run commands in their own Codespace), rate limits, and a log of who ran what that never contains secrets or full command output.
- **Cost surprise:** a runaway job burns the user's quota. Always set an idle timeout and a retention period.

## 8. Not decided yet: where to render video

Text to speech fits in a Codespace. Video **rendering** is heavier. Options being looked at (see the chat summary; verify prices before choosing):

- A bigger Codespace machine for short bursts (burns the free quota quickly).
- Oracle Cloud Always Free (cut to 2 Arm cores and 12 GB in June 2026; idle instances can be reclaimed).
- An hourly-billed cloud server that is only switched on while rendering.

The relay design above does not change: only the machine behind `codespace_run` would.

## 9. Housekeeping

- `main` already contains the first version of `/api/mcp` (single-proxy, read-only by default). It is replaced by step 3.
- Delete branch `test/vercel-ssh-check`.
- Do not store real tokens, proxy keys, `DATABASE_URL`, `MASTER_KEY` or `SESSION_SECRET` in this repo.

## 10. One repo, no Vercel (owner directive, 2026-12-06)

The owner wants the two apps in **one GitHub repo**, and Vercel retired. Render is the only
host. This section records the decision; it does not change the build order above.

### One repo

- **Proposed default:** `REMAREMA6/token-proxy` stays as the single repo. It already has the
  CI workflow and is the Render target.
- The old vault app goes in as a **branch** named `vault` in that repo. Branches may have
  unrelated histories; that is fine.
- After the `vault` branch is pushed, **archive** the old `REMAREMA6/vault` repo. Do not
  delete it — its history stays readable.
- Renaming `token-proxy` to a neutral name is optional and not required for this step.

### Vercel retirement

- Remove both Vercel projects: `token-proxy` and `vault`.
- Do this **after** the Render Docker deploy is live and verified. Deleting first takes the
  live proxy down.
- Point the domains at Render and confirm they answer before deleting the Vercel projects.
- The vault app is archived, not redeployed. If it must stay live, add it as a second Render
  service; do not keep Vercel for it.

### Order

1. Finish the Render Docker deploy and verify the proxy (sections 1–7).
2. Push the vault app as branch `vault` into the single repo; archive the old `vault` repo.
3. Delete both Vercel projects.

### Status (2026-12-06)

- Render Docker web service is **live**: `token-proxy-wb30.onrender.com`
  (`srv-dcao07nlk1mc73ava650`, free plan, Ohio, health check `/login`).
- Smoke test passed on Render: signup, create proxy, delete proxy. Test user removed by exact
  email; existing users and proxies untouched.
- `vault` app preserved as branch `vault`; old `REMAREMA6/vault` repo archived.
- Vercel projects `token-proxy` and `vault` deleted. Their old URLs now return 404.
- `christian-amenofis` Vercel project was left in place; it is outside this directive.
- Render is now the only host for these two apps.
- `d94a205` fixes public URLs behind Render's proxy. The logout redirect and generated skill
  URLs now use `x-forwarded-host`/`x-forwarded-proto` instead of the container's
  `0.0.0.0:10000` address. Verified live: `/` ends at
  `https://token-proxy-wb30.onrender.com/login`, and a created proxy's skill URL uses the
  public host.

### Status (2026-12-07): MCP reworked (plan step 3 and 6)

- `/api/mcp` now works for **any** proxy. The tool `proxy_request` takes `proxy_id`,
  `proxy_key`, `method`, `path`, `body`. The old env vars (`MCP_SECRET`, `MCP_PROXY_ID`,
  `MCP_PROXY_KEY`, `MCP_ALLOW_WRITE`) are gone. The proxy key is the lock. Write methods are
  allowed because text to speech needs POST.
- The MCP only calls this site's own proxy (`127.0.0.1:$PORT`). The target is never built
  from request headers. It does not know the services behind the proxy.
- Binary responses are not returned through the MCP. Text is cut at 60,000 characters.
- The generated `SKILL.md` has a new section that explains the MCP route.
- Tested locally against a fake proxy. **Not yet tested live on Render**: that needs the branch
  merged, then the connector added in Claude.
- Still not built: the Codespace command tool (step 4) and background jobs (step 5).
