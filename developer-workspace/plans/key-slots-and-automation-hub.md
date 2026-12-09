# Key slots + Automation Service hub

Status: implementing.
Branch: `plan/github-automation-service`.

## What was asked

1. **Key slots.** A proxy keeps one active key per skill slot:
   - `direct` — the normal `SKILL.md`
   - `service:<id>` — the automation skill for that service (e.g. `service:github`)

   Generating a file in a slot revokes only that slot's previous active key. Slots are
   independent. The proxy gate accepts any non-revoked key for the proxy.

2. **Automation Service hub.** Nav entry `Automations` → `/automations` → one card
   `GitHub automation` → `/github` (existing page, unchanged behaviour). Back link on `/github`.

Out of scope: new services, the AI helper, any redesign, the `Downloads` generic draft
(discarded — a second implementation that never lived in this repo).

## Change points

| File | Change |
|---|---|
| `scripts/schema.sql` | `proxy_keys.scope TEXT NOT NULL DEFAULT 'direct'` |
| `app/api/proxies/route.js` | create inserts `scope='direct'` |
| `app/api/proxies/[id]/regenerate/route.js` | revoke `scope='direct'` only; insert `'direct'` |
| `app/api/services/github/skill/route.js` | revoke `scope='service:github'` only; insert that scope |
| `app/p/[id]/[[...rest]]/route.js` | already matches any non-revoked key — verify, no change expected |
| `components/GitHubAutomation.js` | confirm + notes: replaces the previous GitHub file's key only |
| `components/AppShell.js` | `GitHub automation` → `Automations` (`/automations`, active on `/github*`) |
| `app/automations/page.js` | new hub page, one card, services array local |
| `app/github/page.js` | `← All automations` back link |
| `developer-workspace/plans/github-runtime-verification.md` | amend the key line to the slot rule |

## Migration

```sql
ALTER TABLE proxy_keys ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'direct';
```

Additive only; existing keys become `direct`. No row is updated or deleted.
Tested on a separate Neon branch, then applied to the token-proxy project's primary branch.

## Acceptance checks

- GitHub SKILL.md generated twice: first key 401, second works.
- Normal SKILL.md regenerated twice: first key 401, second works.
- GitHub key survives a direct regenerate, and the direct key survives a GitHub generate.
- Non-GitHub proxy → 400; another user's proxy id → 404.
- Existing proxies and keys keep working after the migration.

## Test setup

E2E is fixture-backed (`E2E_UI=1`) and cannot prove key revocation. The slot behaviour is
proven with real SQL on a throwaway Neon branch, using only rows created for the test.
