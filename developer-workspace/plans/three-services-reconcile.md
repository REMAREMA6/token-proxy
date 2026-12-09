# Services plan: tokens, proxies, and user-made services

Status: PLAN (rewritten 2026-12-09 after the owner corrected the first version). Nothing in this file is built yet.
Written from conversations with the owner (Victor). Read `AGENTS.md` first. Its rules (never delete real user data, never log secrets) apply to everything below.

## 1. The model in plain words

**Token and proxy.**
- A user adds a token with only a **name** and a **value**. No host. A user can add many tokens.
- Adding a token creates a **proxy**: the hidden token plus its proxy key (shown once, can be regenerated, can be switched off).
- The proxy does not limit anything and adds no security rules of its own about what the token can do. Limits belong in the token (the user scopes it when they create it).

**Service.**
- A service is **separate from a proxy**. The user creates it, and it stays until the user deletes it.
- To create one the user gives it: a **name**, a **host**, and the **proxy** it should use (plus any other detail that type of service needs). Host is asked here, not when the token is added.
- Two types:
  - **Direct service.** Generates a `SKILL.md` that tells an agent how to reach the proxy for that host. Access only.
  - **Automation service.** Generates a `SKILL.md` that tells an agent how to do specific jobs through the proxy for that host.
- One proxy can back many services (for example a direct and an automation service) with no conflict.
- Generating a new `SKILL.md` for an automation service **replaces that service's old `SKILL.md`**. It never changes the proxy or its key.

**Templates.**
- Services are created from templates. Built-in first: **GitHub automation**.
- Users can also make and save **their own templates**.

**AI helper.** Suggests only (names, next click, template ideas). It looks at the user's context. It never creates, edits or deletes anything and never sees tokens or proxy keys.

**Host is locked to the service, not the proxy.**
- Each service has its own address. An agent using that service can only reach that service's host. Nothing the agent sends can change it.
- The same proxy used through a different service reaches that other service's host, and only that one.

**Out of scope for now.** Codespaces and terminal commands (the server rebuilds a request as a command, for example `gh` in Docker) will come later as another type of service. See `docker-relay-migration.md`. This plan builds only the GitHub automation service: an agent can reach everything GitHub allows through the proxy.

## 2. What exists today (checked 2026-12-09)

- A proxy row holds `name`, `host`, on/off, one encrypted token and keys (`scripts/schema.sql`).
- The agent address is `/p/<proxy_id>/...` and `app/p/[id]/[[...rest]]/route.js` forwards to `https://<proxy.host>/...`. So the host is locked **to the proxy** today. This must move to the service.
- `/new` asks for name, host and token together and downloads one generic `SKILL.md` (`lib/skill.js`).
- The MCP tool `proxy_request` takes `proxy_id`, `proxy_key`, `method`, `path` (`app/api/mcp/route.js`).
- There are no services, no templates, no automation, no AI helper.

## 3. Rules for the work

- Never delete or break real user data. Existing proxies and the `SKILL.md` files already handed to agents must keep working (see migration, workstream A).
- The proxy forwards what the token allows. **Do not add permission rules to it.** If something must be limited, the user scopes the token.
- The host lock lives on the service address. A request through a service must go only to that service's host. Keep the existing safe-path checks (no `..`, no full URLs, no redirects followed, token scrubbed from replies, size, timeout and rate limits).
- Automation `SKILL.md` files tell the agent to **test** each action and report what the token allows. A 403 or 404 means the token's scope does not allow it, not that the proxy blocked it.
- The AI helper never writes data and never sees tokens or proxy keys.
- Every generated `SKILL.md` keeps the rules: never print or repeat the key, never ask for the real token.

## 4. Workstreams (each is a separate job for a separate agent)

The coordinator (Claude in this chat) splits the work, hands it out, and checks each handoff. The coordinator does not build. Do jobs in the order in section 5.

**A. Data model and migration.**
Add a `services` table: id, user, name, type (direct or automation), host, proxy_id, template_id (optional), created_at. Make `proxies.host` no longer required for new proxies. Add a `templates` table (built-in and user-made). Add a `service_id` column (nullable) to `request_logs` so activity shows per service as well as per proxy.
Migration: for every existing proxy that has a host, create one direct service with that name and host. Do not delete or rewrite existing rows. Keep the old `/p/<proxy_id>/...` route working so `SKILL.md` files already given to agents do not break (it keeps using the old stored host).
Done when: a copy of the database migrates with zero rows lost, old `/p/...` requests still work, and new proxies can be created without a host.

**B. Token flow.**
Change `/new` and `POST /api/proxies` so adding a token takes only name and value. The proxy key is shown once as today. The `SKILL.md` download moves out of this screen (it belongs to services).
Done when: a user can add five tokens with only name and value and see five proxies, each with an on/off switch and key regeneration.

**C. Service request route (the host lock).**
New route, for example `/s/<service_id>/...`. It checks the proxy key of the service's proxy, the proxy's on/off switch, rate limits, and then forwards only to the service's own host with the proxy's real token. Same safety checks as today's route. Update the MCP tool to take a service id for service requests.
Done when: a test shows a request through service X cannot reach service Y's host or any host in the path or headers, and the same proxy works through two different services at two different hosts.

**D. Direct service: create and manage.**
A "Create direct service" screen: name, host, pick a proxy. Lists the user's services. Generate or regenerate the access `SKILL.md` (adapt `lib/skill.js` so it points at the service address). Delete a service (the proxy is untouched).
Done when: a user creates, regenerates and deletes a direct service and the proxy keeps working throughout.

**E. Automation service and templates.**
"Create automation service": pick a template, name, host (prefilled by the template), pick a proxy. Generating the `SKILL.md` replaces the old one for that service. Users can save their own templates. Built-in template one: **GitHub automation**. Its `SKILL.md` explains everything a GitHub token can do (repos, issues, pull requests, Actions, Codespaces management through the API, and so on), each shown through the service address, plus a "test first" section: how to try an action, how to read 401, 403 and 404, and to tell the user which scope is missing instead of retrying.
Done when: an agent holding only the generated GitHub file and the proxy key can list repos and attempt one write action through the service, reports clearly when the token lacks scope, and regenerating the file replaces the old one without touching the proxy.

**F. AI helper.**
A suggestion panel. It can see proxy names, service names, hosts, on/off status and recent activity. It can suggest names, templates and the next click. It cannot see tokens or keys and has no write access of any kind.
Done when: it suggests a name and explains the next step, and a review of its code shows no way to change data.

**G. Navigation, tests and docs.**
Home shows proxies, services and the AI helper in a clear layout. Update the e2e tests. Update `README.md` and the `/how` page in the owner's words.
Done when: tests pass and the docs describe tokens, proxies, services, templates and the host lock correctly.

## 5. Order

1. Owner approves this rewritten plan (open questions below can be settled as we go).
2. **A** first (everything depends on it).
3. **B** and **C** next. They can run side by side after A.
4. **D** after C. **E** after D.
5. **F** after E, when there are real services for it to look at.
6. **G** last.

The coordinator checks each job against its "Done when" line before the next job starts. Use a separate database (a Neon branch) for any destructive test. Never touch the production data.

## 6. Open questions for the owner

1. Should an agent hold one key per proxy (as now, shared by all services on that proxy) or a separate key per service? One key per proxy is simpler and matches what you described. A key per service lets you switch off one service without touching the others.
2. Can a user edit a service's host after creating it, or must they delete and recreate it?
3. What can a user template contain: only the `SKILL.md` text and a default host, or more?
4. Should the AI helper be a panel on every page or its own page?

## 7. Tracker (the AI doing the work updates this as it works)

Branch: `docs/three-services-plan` (work branches come off this; never push to `main` without the owner saying so, because `main` redeploys the live app)
Last updated: 2026-12-09

### How to keep this tracker
- Update this section **in the same commit** as the work it describes. Do not batch updates for the end.
- Before starting a job: set its status to `In progress` and add a line to the running log.
- When finished: set `Done`, and write evidence in the notes (file paths, commit, what you tested). If you could not test something, say so plainly.
- If blocked or you changed the plan: set `Blocked` or `Changed`, and say why. Do not quietly drop or reshape a job.
- Statuses: `Not started`, `In progress`, `Blocked`, `Changed`, `Done`.
- Never write real tokens, proxy keys, or secrets here (see `AGENTS.md`).

| ID | Job | Status | Evidence / notes |
|---|---|---|---|
| TS-01 | Owner reviews the rewritten plan and answers the open questions (section 6) | Not started | Waiting on the owner |
| TS-02 | A: Data model (services, templates) and safe migration of existing proxies | Not started | |
| TS-03 | B: Add token with name and value only | Not started | |
| TS-04 | C: Service request route, host locked to the service, MCP updated | Not started | |
| TS-05 | D: Direct service create, regenerate, delete | Not started | |
| TS-06 | E: Automation service, templates, built-in GitHub automation `SKILL.md` | Not started | |
| TS-07 | F: AI helper (suggestions only) | Not started | |
| TS-08 | G: Navigation, tests, `README.md` and `/how` page | Not started | |
| TS-09 | Final check: each job meets its "Done when" line | Not started | Coordinator signs off |

### Running log
- 2026-12-09: First plan written, then found wrong in several places (it treated the three services as menu sections and kept host on the proxy).
- 2026-12-09: Plan rewritten from the owner's corrections: tokens need only name and value; services are user-made and separate from proxies; host is locked to the service; templates are built-in and user-made; Codespaces is a later service type.
