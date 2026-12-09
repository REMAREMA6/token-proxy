# Three services plan: reconcile the product to what the owner wants

Status: PLAN. Nothing in this file is built yet. Written 2026-12-09 from a conversation with the owner (Victor).
Read `AGENTS.md` first. Its rules (never delete real user data, never log secrets) apply to everything below.

## 1. What the owner wants (plain words)

The **proxy** is the core. It holds the user's tokens and hides them. The proxy does not limit anything and adds no security of its own. Limits belong in the token itself (the user scopes the token when they create it).

Under the proxy there are **three services**:

1. **Direct service.** Helps the user get a `SKILL.md` that tells an agent how to reach the proxy. Access only.
2. **Automation service.** Helps an agent do a specific job through the proxy. It is a *category*. It has a menu of automations inside it. The user opens Automation, then picks one, for example **GitHub automation**. The GitHub automation is the first one, not the only one. Its `SKILL.md` explains everything the GitHub token can do and how to do it through the proxy. The agent tests what works; if something fails, the token's scope does not allow it.
3. **AI helper.** Gives suggestions only. It sees the user's context and guides them ("name your proxy this", "click here, then here"). It does not set up anything itself.

## 2. What exists today (checked 2026-12-09)

| Wanted | In the repo today |
|---|---|
| Proxy (hides token, key, on/off, logs) | Yes. Working. |
| Direct service | Partly. `lib/skill.js` builds one generic access `SKILL.md`, and `/new` downloads it. But it is not presented as a "service". There is no Direct service page or name. |
| Automation service | No. No category, no menu, no GitHub automation `SKILL.md`. |
| AI helper | No. |
| Picking a service in the UI | No. Home shows one list of proxies and `/new` is one form. |

So only the proxy exists, plus the access file that will become the Direct service.

## 3. Rules for the work

- The proxy stays as it is. **Do not add limits or checks to it.** If something must be restricted, the answer is "scope the token".
- Automation `SKILL.md` files are written so the agent **tests** each action and reports what the token allows.
- The AI helper never creates, edits or deletes anything. Suggestions only.
- Every `SKILL.md` that mentions the key keeps the rule: never print or repeat the proxy key.

## 4. Workstreams (each is a separate job for a separate agent)

The coordinator (Claude in this chat) splits, hands out, and checks. The coordinator does not build.

**A. Shape the home screen and navigation.** One place where the user chooses: Direct, Automation, or AI helper. Inside Automation, a list of automations, with GitHub first. No behaviour change to existing proxies.
Done when: the user can reach all three from the UI, and Automation shows a list with one entry, GitHub.

**B. Direct service.** Give the existing access `SKILL.md` flow a proper home and name. Reuse `lib/skill.js`. No new logic needed beyond the page.
Done when: a user who picks Direct gets the same file as today, under the Direct name.

**C. Automation service: structure.** Decide how an automation is stored and listed so more can be added later (for example a folder or list of automation definitions, each with a name, the host it needs, and its `SKILL.md` text). Keep it simple. GitHub is entry one.
Done when: adding a second automation means adding one entry, not changing the page.

**D. GitHub automation `SKILL.md`.** Written for an agent. Lists what a GitHub token can do (repos, issues, pull requests, Actions, Codespaces, and so on), each shown through the proxy path, plus a "test first" section: how to try an action, how to read 401/403/404, and to tell the user which scope is missing instead of retrying.
Done when: an agent holding only this file and a proxy key can list repos and attempt one write action through the proxy, and reports clearly when the token lacks scope.

**E. AI helper.** Suggestion panel only. Decide what context it can see (proxy names, hosts, on/off, recent activity) and what it may say. It must never see real tokens or proxy keys.
Done when: it can suggest a proxy name and explain the next click, and has no way to change data.

**F. Tests and docs.** Update the e2e test for the new navigation. Update `README.md` and the `/how` page to describe the three services in the owner's words.

## 5. Order

1. Owner approves this plan (and answers the open questions below).
2. Start **C** and **D** together (they do not touch each other). **B** can run alongside.
3. **A** after C is decided, so the menu matches the structure.
4. **E** last. It is the least certain.
5. **F** at the end.

The coordinator checks each handoff against the "Done when" line before the next one starts.

## 6. Open questions for the owner

1. For Direct and Automation, does the user still add a token and get a proxy first, then pick a service? Or pick the service first, and the token step happens inside it?
2. Should the GitHub automation `SKILL.md` list everything the GitHub token can do, or the most useful groups first (repos, pull requests, Actions, Codespaces) and the rest later?
3. Should the AI helper be a panel on every page, or its own page?
4. Does the existing Codespaces relay plan (`docker-relay-migration.md`) become another automation under the Automation service, after GitHub?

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
| TS-01 | Owner answers the four open questions (section 6) | Not started | Waiting on the owner |
| TS-02 | A: Home screen and navigation for the three services | Not started | |
| TS-03 | B: Direct service page (reuse `lib/skill.js`) | Not started | |
| TS-04 | C: Automation service structure (list of automations, GitHub first) | Not started | |
| TS-05 | D: GitHub automation `SKILL.md` (test-first, scope-aware) | Not started | |
| TS-06 | E: AI helper (suggestions only, no write access) | Not started | |
| TS-07 | F: Tests, `README.md` and `/how` page updated | Not started | |
| TS-08 | Final check: each job meets its "Done when" line | Not started | Coordinator signs off |

### Running log
- 2026-12-09: Plan written. Repo checked: only the proxy exists, plus the generic access `SKILL.md` (`lib/skill.js`) that becomes the Direct service. No Automation service, no AI helper, no service menu.
