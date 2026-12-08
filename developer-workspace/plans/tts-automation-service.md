# TTS automation service: plan

Status: PLAN. Nothing in this file is built yet. Written 2026-12-08 from a conversation with the owner (Victor).
Read `AGENTS.md` first. Its rules (never delete real user data, never log or commit secrets) apply to everything below.
This plan builds on `docker-relay-migration.md`. Where the two differ, this file records the newer owner decisions.

## 1. The idea in plain words

Some people want to make audio with Inworld AI but have no PC. The token proxy already hides their real tokens.
We add a **service** to the website: "TTS automation". A service is a **guide plus a generated skill file**. It is
not a place that stores tokens.

The person opens the site, picks the service, and follows it:

1. The site tells them which three kinds of proxy the service needs (Codespace, Inworld, Google Drive) and where
   to get the token for each one.
2. If they do not have those proxies yet, they add them the normal way and give each a clear name.
3. On the service page they **tick** which of their own proxies fill each role. They may have 10 or 20 proxies. The
   choice is theirs, and they know which is which because they named them.
4. The site generates **one `SKILL.md` with everything inside it**: addresses, proxy ids, proxy keys, the MCP
   address, the steps to connect the MCP to their own Claude, and the instructions for the job.
5. They give the file to Claude. Claude then turns any text they ask for into audio and saves it in their Google Drive.

Users are not technical. They should never have to save a key or edit a file. Open the site, tick three proxies,
download one file, give it to Claude.

## 2. Owner decisions (2026-12-08) - these are fixed

- **Services hold no tokens.** A service explains the how. The tokens live in individual proxies.
- **All proxies stay individual.** One proxy per token, each with its own id, key and on/off switch. Nothing merged.
- **The Codespace is the workbench.** Every job runs inside the user's GitHub Codespace. Each service adds one more
  thing to it: Codespace + Inworld makes audio, Codespace + Google Drive saves it, Codespace + FFmpeg edits video.
- **Everything is inside the generated skill file**, including the proxy keys. Users must not have to paste or store
  keys themselves.
- **The off switch is the safety.** Turning a proxy off makes its key useless at once. Regenerating a key revokes
  the old one, and the service then produces a fresh skill file with the new keys.
- **No GitHub Actions for this service.** The work runs in the Codespace. The Docker container is only a relay.
- **Audio does not come back through the chat.** It is saved to the user's Google Drive.
- **Keep it simple.** No clever extras. Each step below must be small and testable.
- **Only one skill file is active per service.** Generating a new file makes the previous one invalid at once.
  This holds for every kind of service (see section 2a). The reason: users forget where they uploaded the first
  file. A new file must never leave an old working copy lying around in some old chat or project.
- **Users tick the proxies.** A Workbench service does not create proxies and holds no tokens. The user ticks which of
  their own proxies fill each role. Adding another proxy later is separate and does not concern the service unless it
  is ticked.
- **A wrong choice means the service does not work.** The service page says so in plain words before a file is
  generated. Users will make mistakes, so the plan below also checks for them.
- **The skill file lets Claude check the choice.** Before a job, Claude confirms each proxy is the right one. If one is
  wrong, Claude tells the user exactly which proxy is wrong and why, so the user knows where the mistake is.
- **The platform gets an optional setup helper**: a chat assistant that guides users on names, hosts, where to get
  tokens, and which of their proxies suit a service. It only reads. The user always makes the final choice. The user
  brings their own AI key, because the owner cannot carry the cost. See section 6a.
- **Do not hard-code services.** The steps and guidance for each service are data that the page, the skill generator
  and the helper all read (section 2b). A new service is added without rewriting them.

## 2a. Kinds of service, and the one-active-file rule

There are two kinds of service. The names are working names and can be changed.

| Kind | What it is | Example | Proxies ticked into it |
|---|---|---|---|
| **Direct service** | The user talks straight to one API through one proxy. No Codespace. | "Use Inworld on its own": test a voice, make a short sample | one |
| **Workbench service** | The Codespace is the base and one or more other proxies are used from inside it. | "TTS automation": Codespace + Inworld + Google Drive | several (three for TTS) |

The rule for both kinds: **a service has exactly one active skill file.**

How it works:

- A skill file contains proxy keys. Generating a new file **rotates the keys of every proxy that is ticked into that
  service**, which revokes the old keys. The old file stops working because its keys are dead. No separate "is this
  file valid" check is needed.
- For a Direct service this rotates one key. For a Workbench service it rotates all of its proxies' keys together.
- The rotation is done in **one database transaction**. A file is either fully new or the old one is still fully
  valid. There is never a half-valid state.
- Every file carries a small header: service name, a generation number and the creation time. Claude and the user can
  see which file is the current one. The service page shows "Current file: number N, created <time>. Older files no
  longer work."
- The MCP address does not change when a file is regenerated. Only the keys change.
- A proxy can be ticked into **one** service at a time. The tick list shows a proxy that another service already uses
  as unavailable and names that service. To use the same token in a second service, the user adds another proxy for
  it. This keeps the rule clean, because rotating one service's keys can never break another service. A Direct
  service and a Workbench service can both reach the same Codespace through different proxies, and both files stay
  valid. Generating a new Workbench file only affects the earlier Workbench file.
- Switching a proxy off still works on its own. It makes that key useless without generating anything.
- The page tells the user in plain words: "Lost your old file? Generate a new one. The old one stops working
  immediately."

## 2b. Services are data, not hard-coded (proposal)

Each service is described by a small definition, kept as data (a file or a table row), not buried in code. A definition
holds:

- the service name and its kind (Direct or Workbench), and a plain sentence on why it has that name (for example,
  "workbench" because the work is done on the Codespace workbench);
- the roles it needs. For each role: a label, the host a proxy for that role must be locked to, one harmless
  read-only call that proves the proxy works, and a plain "where to get this token" text;
- the steps that go into the generated skill file.

The service page, the skill generator and the setup helper all read the same definitions. Adding a later service,
for example Codespace + FFmpeg for video, means adding a definition.

For TTS automation the roles are (the check calls are to be confirmed during the build):

| Role | Expected host | Harmless check |
|---|---|---|
| Codespace | `api.github.com` | list the user's Codespaces |
| Inworld | `api.inworld.ai` | list the voices |
| Google Drive | `www.googleapis.com` | read the Drive account info |

## 3. The three tokens

| # | Token | Used by | For what |
|---|---|---|---|
| 1 | GitHub token with the `codespace` scope | the Docker container on Render | connect to the user's Codespace with `gh codespace ssh` and run commands |
| 2 | Inworld API token | the job inside the Codespace (through the Inworld proxy) | generate the audio |
| 3 | Google refresh token (plus the Google app's client id and secret) | the job inside the Codespace (through the Drive proxy) | upload the finished audio to the user's Drive |

Notes:

- The Codespace already has its own GitHub login inside it, so token 1 is the only GitHub token needed. Nothing GitHub
  related is copied into the Codespace.
- The real tokens never enter the Codespace. The Codespace script calls the proxy addresses with proxy keys.
  This keeps the promise that the AI never sees a real token.
- The proxy key that goes into the skill file is not a real token. It can be switched off or replaced at any time.

## 4. How one job runs

1. The user asks Claude: "Turn this text into audio" (any text, any voice).
2. Claude sends one request through the MCP to the container on Render, naming the Codespace proxy.
3. The container checks the proxy key and the on/off switch, decrypts the GitHub token in memory, and runs
   `gh codespace ssh -c <codespace> -- '<command>'`. If the Codespace is shut down, it starts it first.
4. Inside the Codespace the job script splits the text into chunks and sends each chunk to the **Inworld proxy**.
   It joins the audio into one file.
5. The script sends the file to the **Drive proxy**, which uploads it to the user's chosen Drive folder.
6. The job writes a short result note (success or error, file name, Drive link) so Claude can read it and report back.
7. For long jobs the script runs in the background and Claude polls for the result (see step 5 in section 6).

## 4a. What exists today and what is missing

| Piece | State |
|---|---|
| Proxy for any API host, key check, on/off, regenerate key, logs | built |
| Docker image on Render with `gh` and `openssh-client` | built (Dockerfile) |
| MCP endpoint with one tool, `proxy_request`, for any proxy | built, 2026-12-07 |
| Generated per-proxy `SKILL.md` (`lib/skill.js`) | built |
| MCP tool that runs a command in a Codespace | **not built** |
| Background jobs and a status call | **not built** |
| Google refresh handling in the proxy | **not built** (see step 1) |
| Service page and the generated service skill | **not built** |
| The audio job script | **not built** |
| Service definitions (data) | **not built** |
| Tick-list service page with host and test checks | **not built** |
| Setup helper chat (read-only, user's own AI key) | **not built** (phase 2) |

Observed 2026-12-08: a Drive proxy returned `401 invalid authentication credentials` from Google. The likely cause is
that the proxy forwards a stored access token as it is and never refreshes it, so the token expired. Confirm in the
proxy's logs before building step 1.

## 5. Safety rules for the whole service

- The command tool is a remote shell on someone's Codespace. Treat its lock as security-critical.
- The lock is the proxy key of the Codespace proxy, plus the on/off switch. A user can only reach the Codespace behind
  their own proxy. Cross-user access returns 404, like the rest of the app.
- Never log real tokens, proxy keys, command output or full commands. Log: time, proxy id, Codespace name, command
  length, exit status, duration.
- Pass the GitHub token to `gh` only through the `GH_TOKEN` environment variable of that one process. Never put it on
  a command line, in a log or in an error message. Build the process with an argument array, not a shell string.
- Cap command time and output size. Rate limit per proxy.
- Always set `idle_timeout_minutes` and `retention_period_minutes` on any Codespace the service creates, and never
  delete a Codespace the service did not create.
- The generated skill file contains proxy keys. Tell the user plainly to treat it like a password and where the
  off switch is. A leaked file can be killed by switching the proxy off.
- No real token, proxy key, `DATABASE_URL`, `MASTER_KEY` or `SESSION_SECRET` is ever stored in this repo, in a test,
  or in a plan file.

## 6. Build steps, in order

Each step ends with a test. Do not start the next step before the test passes. Every change goes on a branch and is
merged only after the owner approves.

### Step 1. Google refresh handling in the proxy
- Add a token kind for Google: the user stores the refresh token, client id and client secret. All are encrypted
  the same way as any token (AES-256-GCM envelope, `MASTER_KEY` from env).
- Before forwarding a request, the proxy exchanges the refresh token for a short-lived access token (about one hour),
  keeps it in memory until shortly before it expires, and attaches it. The refresh token and the client secret never
  leave the server.
- If Google rejects the refresh, return a clear error that names the cause (revoked or invalid refresh token). Do not
  retry in a loop.
- Test: with a test refresh token, a Drive call succeeds, then still succeeds after the access token has expired.
  The existing Drive proxy 401 is fixed.

### Step 2. The Codespace command tool in the MCP
- Add a second MCP tool, for example `codespace_run`. Inputs: the Codespace proxy id and key, the Codespace name
  (optional when the user has only one), and the command.
- The tool checks the key and the on/off switch, decrypts the GitHub token for the length of one command, starts
  the Codespace if needed, runs `gh codespace ssh`, and returns exit status and capped output.
- Follow every rule in section 5.
- Test, in this order: `echo hello`; a command that fails (check the exit status comes back); a key that is wrong or
  switched off (must be refused); a very long output (must be cut); another user's proxy id (must return 404).

### Step 3. Long jobs
- A single web request cannot wait for hours. Text to speech with a big text can take a long time.
- Add a way to start a job in the background inside the Codespace (for example `nohup ... &`), write its log and a
  result file, and return a job id at once.
- Add a status call (for example `codespace_job_status`) that returns running, finished or failed, and the end of
  the log. Claude polls it.
- Test: start a job that sleeps, poll it until finished, and check that a failed job reports failure.

### Step 4. The audio job script
- A small tested script that Claude places in the Codespace and runs. It does these things:
  1. take text, a voice name and a format (mp3 or wav);
  2. split the text into chunks that fit Inworld's limit (check the limit in Inworld's current documentation before
     writing this);
  3. call the Inworld proxy for each chunk and join the audio;
  4. upload the result to the Drive proxy, into the folder the user named;
  5. write the result note.
- The script reads proxy addresses and keys from a small file that Claude creates from the skill. The file is
  created in the Codespace, kept out of git (add it to `.gitignore`) and never printed.
- Test: a one-sentence sample, then a one-minute text, then a text large enough to need several chunks. Check the
  audio is in Drive each time.

### Step 5. The service page on the site
- A "Services" area with the first card "TTS automation", built from the service definition (section 2b).
- One slot per role (Codespace, Inworld, Google Drive). Each slot has a short "where to get this token" help text
  that names the exact permissions to choose (`codespace` scope only for GitHub), and a tick list of the user's own
  proxies. If the user has no proxy for a role, a link opens the normal "add proxy" form.
- Above the slots, in plain words: "If you pick the wrong proxy, the service will not work."
- Catch mistakes before any file is generated:
  1. The proxy's host must match the role's expected host. A proxy locked to a different host is refused for that
     slot, with a message that names the proxy and the host that was expected.
  2. One harmless test call per ticked proxy. If it fails, the message names the proxy.
  3. A proxy already ticked into another service is shown as unavailable and names that service.
- These checks cannot catch everything. A user with two Codespace proxies for two different Codespaces can tick the
  wrong one and pass every check. This is why the skill file also checks the setup (step 6).
- Show the ticked proxies grouped on one page, each with its own on/off switch, plus one "switch all off" button.

### Step 6. The generated service skill
- Generate one `SKILL.md` that contains everything: the three proxy ids and keys, the MCP address, how to add the
  MCP to Claude as a custom connector, how to run a job, how to read the result, how to switch things off.
- The proxy keys are shown only once when they are created and only their hash is stored, so the skill is built
  at the moment the proxies are created. After that, "Regenerate service file" creates new keys (revoking the old
  ones) and builds a fresh file.
- Generating a file follows the one-active-file rule in section 2a: it rotates the keys of all the service's proxies in
  one transaction, stamps the file with the service name, generation number and time, and returns the new file once.
- The file has a "Check the setup first" section. For each role it lists the name the user gave the proxy, its id,
  the host that was expected, and the harmless call that proves it works. Before any job, Claude runs those calls and
  compares the results.
- If a check fails, Claude stops and tells the user in plain words which proxy (by its name) is wrong or switched
  off, what was expected, and what to do next. Example: "The proxy named X does not reach Inworld. Tick your
  Inworld proxy on the service page and generate a new file." Claude does not guess and does not retry in a loop.
- The skill tells Claude: test the voice with a short sample first; use the Codespace for the real job; never print a
  key; stop and tell the user on a 401 or "switched off"; do not retry in a loop.
- Test: give the file to a fresh Claude with the MCP connected and ask for one sentence of audio. It must reach Drive
  with no help from the owner.

### Step 7. Off, on and regenerate
- Switching any one of the three proxies off must make the job fail with a clear message.
- Regenerating a key must make the old file stop working at once.
- "Regenerate service file" must produce a new file that works.
- One active file per service: generate a file twice. The first file's keys must be refused and the second file's
  keys must work. Do this for a Direct service and for a Workbench service. In the Workbench case, check that every
  one of the old keys is refused, not just one.
- Check that the rotation is all or nothing: if it fails halfway, the old file must still work completely.
- Check that rotating one service's keys does not affect another service.
- Wrong choices: put the Inworld proxy in the Drive slot and check the page refuses it (host check). Get a wrong
  proxy past the page some other way and check the skill's setup check names the wrong proxy. Tick a proxy that is
  switched off and check Claude says it is switched off.
- Test each of these by hand and write the results in a report under `developer-workspace/reports/`.

### Step 8. Documentation
- Update `README.md` (new MCP tool, new service page).
- Update the plan statuses here and in `docker-relay-migration.md` as each step finishes.
- Add a short user guide on the site's "how" page.

## 6a. Phase 2: the setup helper (optional chat assistant)

Owner idea, 2026-12-08. Build it after the core service works (steps 1 to 8). The service must work without it.

What it is: a chat box on the site that guides users. It is a reader and a guide, not a doer.

What it helps with:

- Suggests clear names for tokens and proxies, and the right host for a token. Wrong names, wrong hosts and
  forgotten names cause most user mistakes.
- Explains where to get each token and which permissions to choose. It may look up current information on the
  internet. It can be wrong, so the page tells users its guidance may be out of date. The checks in steps 5 and 6,
  not the helper, decide whether a choice works.
- When the user picks a service, suggests which of their proxies fit each role. The user always makes the final
  choice.
- Explains why a service has its name (for example, "workbench" because the work happens on the Codespace
  workbench), which helps users understand and sort their services.

Owner rules:

- It only reads. It has no tool that creates, changes, switches off or deletes anything.
- The user brings their own AI key, entered before the chat opens. The owner cannot carry the cost of the AI.
- It reads the service definitions (section 2b) and does not rely on fixed, hard-coded instructions.

Proposed rules (to confirm):

- Its view of the user's data is limited to proxy names, hosts, on/off state and which service uses each proxy. It
  never sees real tokens, proxy keys, key hashes, key prefixes or request logs. Build its context on the server from
  that limited view only.
- The user's AI key is stored like any other token (encrypted, `MASTER_KEY` from env), decrypted in memory for one
  chat call only, never logged, never sent to the browser and never shown again after saving. Calls to the AI are made
  from the server.
- Text fetched from the internet is treated as data, never as instructions.
- Rate limit per user, a cap on message size, and a clear message when the user's AI key is invalid or out of credit.

Build steps for this phase:

1. AI key storage, with a "test this key" check. Decide which AI provider to support first (open question 6).
2. A server chat route that builds its read-only context from the user's proxy names and hosts and the service
   definitions.
3. Internet lookup for token guidance, with results handled as data.
4. The chat box on the site, available on the "add proxy" form and the service page.
5. Tests: the context sent to the AI contains no secret field; with no AI key the chat is off and says why; the helper
   has no way to change anything.

## 7. Limits and risks

- **Render free plan:** the service sleeps after 15 minutes without traffic and takes about a minute to wake. A job
  that runs for a long time must not depend on one open web request, which is why step 3 exists.
- **Codespaces free quota:** a personal free account gets a limited number of compute hours and storage per month.
  A runaway job burns the user's own quota, so always set an idle timeout and a retention period.
- **Codespace may be shut down:** starting it takes time. The tool must wait for it and then run the command.
- **MCP replies are text only:** big or binary results cannot come back through it, which is the reason audio goes
  to Drive.
- **Google refresh tokens can stop working.** A user can revoke access, and some Google app setups give refresh
  tokens a short life. Verify the rules for the app type we use before promising anything to users.
- **Inworld limits and cost:** per-request text limits, rate limits and charges belong to the user's own Inworld
  account. The skill should say so.
- **Arbitrary commands:** the command tool can run anything in the user's Codespace by design. That is why the key
  lock, the off switch, rate limits and logs without secrets are required.

## 8. Open questions for the owner

1. How does a user get a Google refresh token? Options: a short guide that uses Google's own tools, or a small
   "connect Google" button on the site that does the consent flow. The button is easier for users but is more to build.
2. If the user has several Codespaces, how does the skill choose? Proposal: the form asks the user to pick one, and
   the skill names it.
3. Does the job script need its own small repository in the Codespace, or is a single file enough? Proposal: a
   single file placed by Claude, to keep it simple.
4. If the Drive upload fails, where does the audio stay? Proposal: keep it in the Codespace, tell the user the file
   path, and let them retry the upload.
5. Names for the two kinds of service. Working names are "Direct service" and "Workbench service". Pick the final
   names before the service page is built, because they appear in the interface.
6. Which AI provider does the setup helper accept first? Proposal: one provider in the first version.
7. When should the helper be built? Proposal: after step 8, because the service must work without it.
8. The harmless check call for each role (section 2b) must be confirmed during the build, especially the Drive one
   and the permissions it needs.

## 9. After this service

The same pattern serves later services: Codespace + FFmpeg for video, and others. Each service is a guide and a
generated skill. Each token still has its own proxy.
