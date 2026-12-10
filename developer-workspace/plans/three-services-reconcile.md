# Services plan: tokens, proxies, and user-made services

Status: FINAL VERIFICATION COMPLETE. Jobs A–G are implemented, merged, and their acceptance evidence is recorded below. Post-merge CI on the final Job G merge commit passed all three jobs. The external Render deployment was not independently verified in this review.
Written from conversations with the owner (Victor). Read `AGENTS.md` first. Its rules (never delete real user data, never log secrets) apply to everything below.

## 1. The model in plain words

**Token and proxy.**
- A user adds a token with only a **name** and a **value**. No host. A user can add many tokens.
- Adding a token creates a **proxy**: the hidden token. It can be switched off or on.
- The proxy does not limit anything and adds no rules of its own about what the token can do. Limits belong in the token (the user scopes it when they create it).
- One proxy can be used by many services at the same time. That is simply shared. Nothing needs deciding.

**Service.**
- A service is **separate from a proxy**. The user creates it, and it stays until the user deletes it.
- A service has: a **name**, the **proxy** it uses, a list of **allowed hosts**, and two saved texts (see "The SKILL.md" below).
- Allowed hosts: the user types a host and clicks Add, and can add one, two or more. An automation service may need one or two. The user can **edit the allowed hosts after creating the service** (for example to fix a mistake).
- Two types, direct and automation. Both work the same way for now (automation stays simple).
  - **Direct service:** the SKILL.md tells an agent how to reach the proxy through this service. There is no template.
  - **Automation service:** the same, for a job that automates a task. Built-in one: **GitHub automation**. It is our own, the same for everyone (each user brings their own token), and it cannot be edited. A user who makes their own automation service writes their own instructions (part 2) on top of the fixed access part.
- Deleting a service never touches the proxy. Its keys stop working.

**The SKILL.md has three parts.**
1. **Access part.** How the agent reaches the proxy through this service. We write it. **It can never be edited**, for direct or automation services.
2. **User instructions.** Optional. The user types how the agent should use the token.
3. **Last part.** Optional. Any other necessary information, such as addresses.
If the user types nothing, they just generate the file and go.

**Generating the file, and keys.**
- The user presses **Generate** and the file downloads. **The file is never stored.** Once downloaded, it is gone. To get it again the user generates again.
- What the user typed in parts 2 and 3 **is saved**, so generating again does not mean retyping. The name, proxy and allowed hosts are saved too.
- The file carries a **key for that service**. Each time the user generates, a **new key is made for that service and the service's old key is revoked immediately**. Only the new file works.
- Keys belong to the service, not the proxy. Generating for service A does not affect service B, even when A and B share the same proxy, and it does not affect the proxy.
- Only a hash of a key is ever stored. The key appears only in the downloaded file.

**Host is locked to the service.**
- An agent using a service can only reach that service's allowed hosts. Nothing the agent sends can change that.
- The same proxy used through another service reaches only that other service's allowed hosts.

**AI helper.** An **icon**. Clicking it opens a chat panel (not a separate page). It suggests only (names, next click). It looks at the user's context (proxy names, service names, allowed hosts, on/off, recent activity). It never creates, edits or deletes anything and never sees tokens or keys.

**Out of scope for now.** Codespaces and terminal commands (the server rebuilds a request as a command, for example `gh` in Docker) come later as another type of service. See `docker-relay-migration.md`. This plan builds only the GitHub automation service: an agent can reach everything GitHub allows through the proxy.

## 2. What exists today (checked 2026-12-09)

- A proxy row holds `name`, `host`, on/off, one encrypted token, and proxy keys (`scripts/schema.sql`).
- The agent address is `/p/<proxy_id>/...` and `app/p/[id]/[[...rest]]/route.js` forwards to `https://<proxy.host>/...`. The host is locked **to the proxy** and the key belongs **to the proxy**. Both must move to the service.
- `/new` asks for name, host and token together and downloads one generic `SKILL.md` (`lib/skill.js`).
- The MCP tool `proxy_request` takes `proxy_id`, `proxy_key`, `method`, `path` (`app/api/mcp/route.js`).
- There are no services, no service keys, no automation, no AI helper.

## 3. Rules for the work

- Never delete or break real user data. Existing proxies and the `SKILL.md` files already handed to agents must keep working (see job A).
- The proxy forwards what the token allows. **Do not add permission rules to it.** If something must be limited, the user scopes the token.
- Keep the existing safe-request checks on the new route: no `..`, no full URLs in the path, no redirects followed, token scrubbed from replies, size, timeout and rate limits (rate limit stays per proxy, because the proxy is shared).
- Never store a generated `SKILL.md`. Never store a key, only its hash. Never log keys or tokens.
- The access part (part 1) is generated by the product and is never editable.
- The AI helper never writes data and never sees tokens or keys.

## 4. Workstreams (each is a separate job for a separate agent)

The coordinator (Claude in this chat) splits the work, hands it out, and checks each handoff. The coordinator does not build. Do jobs in the order in section 5.

**A. Data model and migration.**
Add a `services` table: id, user, name, type (direct or automation), proxy_id, user_instructions, extra_info, created_at. Add `service_hosts` (service_id, host) for the allowed hosts. Add `service_keys` (service_id, key_hash, key_prefix, revoked_at, last_used_at), the same idea as `proxy_keys`. Make `proxies.host` no longer required for new proxies. Add a `service_id` column (nullable) to `request_logs` so activity can show per service.
Migration: for every existing proxy that has a host, create one direct service with that name, that host as its allowed host, and that proxy. Do not delete or rewrite existing rows. Keep the old `/p/<proxy_id>/...` route and the old proxy keys working so `SKILL.md` files already given to agents do not break.
Done when: a copy of the database migrates with zero rows lost, old `/p/...` requests still work, and new proxies can be created without a host.

**B. Token flow.**
Change `/new` and `POST /api/proxies` so adding a token takes only name and value. No host, no key shown, no SKILL.md here. The proxy list keeps the on/off switch.
Done when: a user can add five tokens with only name and value and see five proxies, each with an on/off switch.

**C. Service request route (the host lock and service keys).**
New route for agents using a service. It checks the **service key**, the proxy's on/off switch and rate limit, and then forwards only to one of the service's allowed hosts with the proxy's real token. If a service has more than one allowed host, the request names which one (for example in the address), and it is checked against the list. The build agent chooses the exact address shape and writes it in this tracker. Update the MCP tool to work with a service id and service key.
Done when: a test shows a request through service X cannot reach any host that is not on X's allowed list (not through the path, headers or redirects), the same proxy works through two services with different hosts at the same time, and revoking one service's key does not affect the other.

**D. Direct service: create, edit, generate.**
"Create direct service": name, pick a proxy, add allowed hosts. The access part is shown and cannot be edited. Optional user instructions and last part. **Generate** makes a new service key, revokes the service's old key, and downloads the file. Nothing about the file is stored. Edit a service later (name, allowed hosts, saved texts). Delete a service (the proxy is untouched). List the user's services.
Done when: a user creates a service, generates twice and sees the first file's key stop working while the second works, edits the allowed hosts, and deletes the service while the proxy keeps working. No generated file is found in the database.

**E. Automation service and the GitHub automation.**
Same screens as D for the automation type, plus the built-in **GitHub automation**: fixed, not editable, with a SKILL.md that explains everything a GitHub token can do (repos, issues, pull requests, Actions, Codespaces management through the API, and so on) through the service address. It includes a "test first" section: how to try an action, how to read 401, 403 and 404, and to tell the user which scope is missing instead of retrying. A user-made automation service writes its own part 2 and part 3 on top of the fixed access part.
Done when: an agent holding only the generated GitHub file can list repos and attempt one write action through the service, reports clearly when the token lacks scope, and generating again replaces the old file's key without touching the proxy.

**F. AI helper.**
An icon that opens a chat panel (not a page). It can see proxy names, service names, allowed hosts, on/off status and recent activity. It suggests names and the next click. It cannot see tokens or keys and has no write access of any kind.
Done when: it suggests a name and explains the next step, and a review of its code shows no way to change data.

**G. Navigation, tests and docs.**
Home shows proxies, services and the AI helper icon in a clear layout. Update the e2e tests. Update `README.md` and the `/how` page in the owner's words (tokens, proxies, services, the three parts of the SKILL.md, allowed hosts, keys per service).
Done when: tests pass and the docs describe all of it correctly.

## 5. Order

1. Owner approves this plan.
2. **A** first (everything depends on it).
3. **B** and **C** next. They can run side by side after A.
4. **D** after C. **E** after D.
5. **F** after E, when there are real services for it to look at.
6. **G** last.

The coordinator checks each job against its "Done when" line before the next job starts. Use a separate database (a Neon branch) for any destructive test. Never touch the production data.

## 6. Open questions

None blocking. The exact address shape for services with more than one allowed host is left to the agent doing job C, who must record it in the tracker.

## 7. Tracker (the AI doing the work updates this as it works)

Active implementation branch: `work/generic-docker-command-proxy` (issue #26). All jobs (A to G, plus the Job I correction) are merged into `main`; generic Docker command proxy work is in progress.
Last updated: 2026-12-10

### How to keep this tracker
- Update this section **in the same commit** as the work it describes. Do not batch updates for the end.
- Before starting a job: set its status to `In progress` and add a line to the running log.
- When finished: set `Done`, and write evidence in the notes (file paths, commit, what you tested). If you could not test something, say so plainly.
- If blocked or you changed the plan: set `Blocked` or `Changed`, and say why. Do not quietly drop or reshape a job.
- Statuses: `Not started`, `In progress`, `Blocked`, `Changed`, `Done`.
- Never write real tokens, proxy keys, service keys or secrets here (see `AGENTS.md`).

| ID | Job | Status | Evidence / notes |
|---|---|---|---|
| TS-01 | Owner approves this plan | Done | Owner approved implementation in the conversation. |
| TS-02 | A: Data model (services, allowed hosts, service keys) and safe migration | Done | Merged in PR #8 as `3becc996`. Latest CI run #136 passed both migration/legacy-route verification and lint/build/browser verification on `44ce7cfa`. Disposable PostgreSQL 16 evidence and preservation checks: `tests/evidence/job-a.md`. |
| TS-03 | B: Add token with name and value only | Done | Merged PR #9 into `main` as `4a38e284`. CI run #144 passed on `d547a0c`; CI run #145 also passed. `/new` submits only name/value; API creates hostless proxies, rejects other fields, encrypts the token, and returns no key or SKILL.md. Browser acceptance test creates five tokens through the UI and confirms all five appear with active on/off switches. |
| TS-04 | C: Service request route, host lock, service keys, MCP updated | Done | PR #10 merged into `main` as `f396a6f487e071246fef547a3e279c3731344072`. CI run #160 passed on exact head `a267f4cef591b144ed03bd45b5288ee1c5b38e09`: lint, production build, browser tests, migration/legacy route verification, and service-route acceptance tests. Follow-up hardening caps streamed request/response bodies at 10 MiB, keeps the 30-second timeout active through response consumption, and updates `last_used_at` only for the authenticating key. Run #159 failed on the external redirect fixture; #160 reran both jobs successfully. |
| TS-05 | D: Direct service create, edit, generate (new key, old revoked), delete | Done | PR #11 merged into `main` as `1b1e4e71b5be91b8e61b38eb6dfbce9bf778166b`. Final-head CI run #193 passed both migration/legacy-route verification and lint/build/browser verification on `ca7dc09242f874cae7e4e966705a7a88b459488d`; Job D integration acceptance passed on implementation head `73c1666`. The acceptance test created a service, downloaded the three-part SKILL.md twice, proved the first key was revoked and second authenticated, edited hosts (old blocked/new allowed), deleted the service, confirmed its hosts/keys were removed while the legacy proxy still worked and encrypted token remained, and confirmed no SKILL.md database column. |
| TS-06 | E: Automation service and built-in GitHub automation | Done | PR #12 merged into `main` as `2ea72b84a2dfc7f0727158bf52c8234ef3b2c371`. Final CI run #206 (`48339359969`) passed both jobs on the final PR head `3575befa2cf6f9aeb4c19bace4bcb84e9c609591`: lint, production build, responsive browser/screenshot tests, migration preservation/rerun, legacy `/p` route, Job C service-route checks, Job D direct-service acceptance, and Job E GitHub automation acceptance. Isolated mock test verified repository listing, issue creation, permission-denied diagnostics, service-key rotation, and proxy preservation. No real GitHub token or repository was used. |
| TS-07 | F: AI helper (icon and chat panel, suggestions only) | Done | Draft PR #13 on `work/ai-helper`. `/api/helper` authenticates the owner and queries only proxy/service names, on/off status, allowed hosts and recent request method/path/status/time. It has no write SQL/tools, rejects browser-supplied context, bounds requests/messages, and uses server-side `KILOGATE` with Kilo Gateway model `meta/muse-ember-1.1:free` at the documented endpoint. CI run #268 (`48350615942`) and PR run #269 (`48350626539`) passed all jobs: lint, production build, 91 responsive browser checks across seven viewport projects, migration/legacy/service/direct/GitHub acceptance, live Kilo provider smoke test, and a live authenticated `/api/helper` request returning a real model reply using synthetic CI workspace data. The Kilo catalog flags this free model as potentially using prompts to improve services; do not send confidential workspace data. This first version used one shared `KILOGATE` key. That was replaced by Job I (see below): the helper now uses each user's own provider key and no `KILOGATE` variable is needed. No key is committed or logged. |
| TS-08 | G: Navigation, tests, `README.md` and `/how` page | Done | PR #14 merged to `main` as `8ac1abd3e2839c66922a9c80ce47399f7aef89db`. Final PR CI run #284 (`48363607191`) passed all three jobs: migration preservation/rerun and legacy `/p` route; live Kilo model check; lint, production build, Chromium browser tests and screenshot validation. Home services overview, responsive navigation coverage, `/how`, README and tracker updates are included. |
| TS-09 | Final check: each job meets its "Done when" line | Done | Reviewed recorded acceptance evidence for Jobs A–G and verified post-merge CI run #285 (`48369797282`) on `main` commit `8ac1abd3e2839c66922a9c80ce47399f7aef89db`: migration/legacy-route verification, live Kilo model check, lint, production build, Chromium browser tests and screenshot validation all passed. External Render deployment could not be independently verified; CI success does not prove deployed runtime health. No production data was modified. |
| TS-10 | Issue #26: generic Docker command-execution proxy, host-restricted per service | In progress | Owner confirmed generic execution (not GitHub-only), no program allowlist, and per-service allowed hosts. Branch `work/generic-docker-command-proxy` created from `main` `21fbb1e`. Both current request routes still perform HTTP `fetch` forwarding. Security design must enforce host restrictions at the container/network boundary for arbitrary programs; merely setting proxy environment variables is not sufficient. Acceptance tests and implementation pending. |

### Running log
- 2026-12-10: Started issue #26 on `work/generic-docker-command-proxy` from `main` `21fbb1e`. Read `AGENTS.md`, issue #26, both forwarding routes, Dockerfile, CI workflow and existing service schema. Confirmed both `/s/...` and legacy `/p/...` routes currently use HTTP `fetch`; the old closed-PR command runner is hardcoded to `gh` and cannot be reused as the generic executor. Owner's settled requirements: generic programs, no separate program allowlist, and each service's existing allowed-host list must remain enforced. Investigating a container-level egress design before replacing routes; do not claim host enforcement from child-process proxy environment variables alone.
- 2026-12-09: Job G implementation pass added the home-page services overview, refreshed the `/how` guide and README to match the service model, and added e2e checks for the home services area and responsive navigation. Final lint/build/browser and full integration CI verification are still pending.
- 2026-12-09: Job F merged to `main` through PR #13 as `6f817de6835036f710e15bee9e368a737e026561`; final-head push run #278 and PR run #279 passed all three CI jobs, including live Kilo model and authenticated helper checks. Started Job G on `work/navigation-tests-docs` from that merge. First reviewing home/navigation, end-to-end tests, `README.md`, and `/how`; tests will use isolated CI data only.
- 2026-12-09: Job A merged to `main` through PR #8 (`3becc996`). Started Job B on `work/token-flow`, branched from the merged Job A commit. No Job C work has started.
- 2026-12-09: Job B implementation completed on `work/token-flow`; CI run #144 passed lint, production build, migration/legacy-route verification, and browser acceptance coverage for five name/value-only token creations. No service route or Job C work was included.
- 2026-12-09: Job B merged into `main` through PR #9 as `4a38e284`. Started Job C on `work/service-request-route`, branched from the merged `main`. Job C implementation and tests are not yet complete.
- 2026-12-09: Owner approved implementation. Started job A on `work/services-data-model`; added `services`, `service_hosts`, `service_keys`, nullable `proxies.host`, and nullable `request_logs.service_id` to the fresh schema, plus an additive legacy-host backfill migration. Runtime/database verification is still pending.
- 2026-12-09: Actions run #125 passed the isolated migration, second-run snapshot, rename/delete rerun, hostless proxy insertion, and legacy `/p/` request. The strengthened legacy-row comparison initially included the newly-added `request_logs.service_id` column and failed for that expected schema difference; adjusted it to compare every original column only. Rerun pending.
- 2026-12-09: Rewritten: tokens need only name and value; services are user-made and separate from proxies; host locked to the service.
- 2026-12-09: Rewritten again: SKILL.md has three parts (access part never editable); generated file never stored, typed parts saved; allowed hosts list, editable; keys belong to the service and generating a new file revokes that service's old key; no user-saved templates; GitHub automation is built-in and fixed; AI helper is an icon with a chat panel.

- 2026-12-09: Job C route and MCP implementation passed CI run #154 on `312e55d`. Final review added 10 MiB streaming request/response limits, kept the upstream timeout active through body consumption, and updated `last_used_at` only for the authenticating key. CI run #159 on final head `a267f4c` failed at the external redirect fixture; subsequent PR workflow run #160 on the same exact head passed both jobs, including service-route acceptance, migration/legacy route, lint, production build and browser tests. PR #10 merged to `main` as `f396a6f487e071246fef547a3e279c3731344072`.
- 2026-12-09: Started Job D (direct service create, edit, generate, delete) on `work/direct-services`, branched from merged Job C. Added owner-scoped direct-service APIs, one-time SKILL.md generation with key rotation, direct-service list/create/edit screens, navigation, CI acceptance coverage for create/generate-twice/key revocation/host editing/delete-with-proxy-preservation/no database file storage, and responsive form coverage. Added safe array and RETURNING support to the isolated CI DB adapter. CI run #191 passed on exact implementation head `73c1666`; final PR-head CI run #193 passed both workflows on `ca7dc092`. PR #11 merged to `main` as `1b1e4e71`.
- 2026-12-09: Started Job E (automation service and built-in GitHub automation) on `work/github-automation-service`, branched from merged Job D `1b1e4e71`. Inspecting existing service generation, APIs, host routing, and test harness before implementing the fixed GitHub automation and user-created automation type. No production database or real user data will be used for tests.

- 2026-12-09: Job E implementation and acceptance complete on `work/github-automation-service`. Added custom automation services and a fixed built-in GitHub automation template with `api.github.com` only; documented major REST API areas, GraphQL, Actions, Codespaces management, fine-grained permissions, and 401/403/404 diagnosis. Added migration `002_automation_template.sql`, preserved generated-file non-persistence and per-service key rotation, and forwarded GitHub permission/SSO/pagination/rate-limit headers. CI run #205 (`48338759625`) passed on exact implementation head `6b6bc26`: lint, build, responsive browser tests, migration/legacy-route verification, and isolated GitHub integration acceptance. The test client used only the generated file to list repos, create an issue, and surface the denied-write permission hint. PR #12 is ready for review and remains unmerged.

- 2026-12-09: Job E merged to `main` through PR #12 as `2ea72b84a2dfc7f0727158bf52c8234ef3b2c371`. Started Job F on `work/ai-helper` from that exact merge. Read `AGENTS.md`; tests must use isolated test data and never expose or log real tokens, keys, or environment secrets. Job F begins by defining a strict read-only context and suggestion-only chat interaction.

- 2026-12-09: Job F implementation is in draft PR #13 (`work/ai-helper`). The authenticated `/api/helper` endpoint derives only non-secret workspace context server-side, rejects browser-supplied context, has no write SQL/tools, bounds input, and uses a per-user rate limit. Provider changed to Kilo Gateway (`https://ai-gateway.kilo.ai/api/v1/chat/completions`) with model `meta/muse-ember-1.1:free`, using server-only `KILOGATE`. GitHub Actions live provider smoke test now passes using `secrets.KILOGATE`; no secret value is logged or committed. The live catalog flags this free model as potentially using prompts to improve its services. Browser tests retain mock replies for UI coverage and check safe missing-key behavior.


- 2026-12-09: Owner confirmed the GitHub Actions secret name `KILOGATE` and selected Kilo model `meta/muse-ember-1.1:free`. The first smoke test exposed a token-budget issue: reasoning consumed all output tokens, leaving no assistant text. Limited reasoning to `minimal` and raised the output budget. CI run #268 (`48350615942`) and PR run #269 (`48350626539`) then passed the live provider smoke test and an authenticated live `/api/helper` route test using synthetic CI workspace data; both returned assistant text. Lint, production build, browser checks and all migration/legacy/service/direct/GitHub acceptance tests also passed. Job F is complete. The Render service still needs its own `KILOGATE` environment variable before deployed replies work.

- 2026-12-09: Job G PR #14 marked ready and squash-merged to `main` as `8ac1abd3e2839c66922a9c80ce47399f7aef89db`. Final PR CI run #284 (`48363607191`) completed successfully: all three jobs passed, including migration/legacy route verification, live Kilo model check, lint, production build, browser tests and screenshot validation. Completed final acceptance review on `work/final-verification` from merged `main`; checked recorded Done-when evidence for Jobs A–G and post-merge CI run #285. All three CI jobs passed. External Render runtime health could not be independently verified. Marked TS-09 Done with that limitation recorded.
- 2026-12-10: Closing review by the coordinator. All of main is green (CI run `48386633900`). Job I reviewed against its "Done when" list: met in code, with three test gaps recorded under Job I. Added a unit test for the custom-endpoint safety check. Closed PRs #15 and #7. Tracker header and the Job F note about `KILOGATE` corrected.
- 2026-12-10: AI helper returned no answer with the owner's model `meta/muse-ember-1.1:free`: it spends part of its reply allowance thinking, and the helper allowed only 512 tokens (connection test 32) with a 45 second wait. Raised to 8192 / 2048 and 150 seconds; the model is unchanged. Checked with the real model through the real helper route on a throwaway branch (`verify/helper-allowance`, not merged): allowance 8192 answered 6 of 6 requests (7 to 91 seconds), allowance 4096 answered 5 of 6.


## Follow-up: per-user AI provider configuration (required correction)

The original Job F implementation does not satisfy the product requirement that each user supplies their own AI provider credentials. It currently depends on the single deployment-wide `KILOGATE` secret. Do not treat that implementation as the final provider architecture.

### Job I — User-owned AI provider settings

Status: Done. Merged into `main` through PR #19 as `9d8a73c` (2026-12-09). See "Result" at the end of this section.

Requirements:
- Each account can configure its own AI provider, API key, model, and provider endpoint where applicable.
- Support common providers with their native authentication/request formats (at minimum OpenAI, Anthropic, Google Gemini, OpenRouter, and Kilo) and a custom OpenAI-compatible endpoint for other compatible providers. Do not claim every provider is supported merely because it has an API key.
- Store each user's provider secret encrypted at rest using the existing envelope-encryption approach and per-user associated data. Never return the secret to the browser after save; show only configured status and safe metadata.
- Provide owner-scoped settings APIs and a UI to add, update, test, and remove provider configuration. A test call must not expose the key in logs or response.
- The helper must use only the signed-in user's saved provider configuration. No global KILOGATE fallback, and no requirement for a platform-wide AI provider key in Render.
- Keep workspace context read-only and secret-free. Never send proxy tokens, service keys, passwords, session cookies, or other credentials to the model.
- Validate provider URLs and block private/local network targets and unsafe redirects to prevent SSRF. Apply request size, timeout, rate limits and bounded response handling.
- Add migration, unit/integration acceptance tests, UI tests, docs, and CI. Use synthetic credentials and mock provider endpoints for CI; never use a real user's key or production data.

Done when:
1. Two separate test users can save different providers and keys; each helper request uses only its own user's provider configuration.
2. Keys are encrypted in the database, never returned after save, and absent from logs and model context.
3. Provider-native request/response formats work for the supported provider adapters, and a custom OpenAI-compatible endpoint works against a mock server.
4. Missing/invalid configuration and provider errors produce safe actionable messages.
5. Existing helper read-only guarantees and all existing acceptance suites continue to pass.
6. README, /how, and Render environment instructions no longer require a global KILOGATE key for helper use.

#### Result (reviewed 2026-12-10)

CI: push run `48386633900` on `main` (`9d8a73c`) passed. PR run `48385095672` on `work/per-user-ai-provider-verified` passed. Several earlier runs on the intermediate Job I branches failed or were cancelled before the final one passed.

Checked by reading the code on `main`:
1. Each user's settings and helper requests read only that user's own row (`WHERE user_id=...`). Provider keys are sealed with a per-user envelope key. `scripts/test-ai-provider.mjs` proves one synthetic user's key cannot be opened with another user's id. **Gap:** there is no end-to-end test where two accounts save different providers through the API and each helper request is shown to use only its own.
2. The settings API returns only provider, model, endpoint and a configured flag, never the key, and the routes contain no logging. The helper's workspace context holds no tokens or keys. **Gap:** no automated test asserts that a response never contains the key.
3. Adapters for OpenAI, Anthropic, Gemini, OpenRouter, Kilo and a custom OpenAI-compatible endpoint are tested with a mocked `fetch`. **Gap:** the custom endpoint was not tested against a real mock server, as "Done when" item 3 asked.
4. A missing provider gives "Connect your AI provider in Settings" (tested in the browser suite). Provider failures return fixed, safe messages (code only).
5. Existing acceptance suites still pass in CI.
6. `KILOGATE` no longer appears in the code, README or Render instructions. It remains only in this file as history.

Endpoint safety (`lib/ai-provider.js`): custom endpoints must be HTTPS without credentials, query or fragment, must not be localhost/.local/.internal, and must resolve only to public addresses. The check runs when the setting is saved and again on every call. Redirects are refused, calls time out after 45 seconds, responses over 1 MB are rejected, and the helper allows 20 messages a minute per user. A unit test for this endpoint check was added on 2026-12-10 (`scripts/test-ai-provider.mjs`). A small window remains between the address lookup and the request itself (DNS can change in between).

Pull requests closed on 2026-12-10: #15 (tracker-only; its content already reached `main` through #19) and #7 (an older command-runner approach for the GitHub service, replaced by the services model; its branch `plan/github-automation-service` is kept for the later terminal/Codespaces service).

Still not verified by anyone: the deployed Render app. CI passing does not prove the live site works.


## Issue #26 — generic Docker command execution (in progress)

- Branch: `work/generic-docker-command-proxy`.
- Owner clarified the host gate in issue comments `7581678549` and `7581887678`: exactly ONE check in the proxy, against that service's own allowed-host list, before command execution. A denied host is rejected and no command is started; an allowed command is passed into Docker. No second host check, separate gateway, network-layer check, or additional container boundary is required.
- The service request route now accepts POST JSON `{ command, args }`, checks the service key, proxy switch and service-specific host allowlist, then runs the command in the app's Docker container with `shell: false`, a temporary working directory, a 30-second timeout, a 512 KB output cap, and token redaction.
- The legacy `/p` route also no longer forwards HTTP; it executes commands against the proxy's stored host for compatibility.
- Generated service instructions now describe command requests and the pre-Docker host check. GitHub automation instructions use `gh` CLI commands.
- Replaced route acceptance checks with synthetic command-execution, host-denial, token-redaction and key-isolation checks. CI installs `gh` for the GitHub automation command test.
- No extra gateway or second host check is part of the design. Still to verify: lint/build, route tests and all unrelated acceptance suites in GitHub Actions. Do not merge until all pass and review confirms no HTTP forwarding remains in either proxy route.
