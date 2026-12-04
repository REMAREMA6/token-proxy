# Token Proxy — Product UI Redesign Plan

Status: In progress
Branch: `redesign-001-product-ui`
Baseline: `main` at `229e3cc353e035f257157e4a8a706a6077d41954`
Scope: Complete application UI/UX redesign. Preserve authentication, encryption, database, proxy routing, and credential lifecycle behavior unless a UI defect requires a narrowly scoped fix.

## Product understanding
Token Proxy is a credential intermediary for AI agents. Owners store an upstream API token encrypted server-side, receive a scoped proxy URL and generated proxy key, and give the agent a generated `SKILL.md`. The agent calls the proxy; the original upstream credential remains server-side.

## Approved direction
A premium developer-infrastructure workspace: information clarity and restrained polish, combining Vercel/Stripe's developer-product structure with Linear/Raycast's interaction discipline. Dark-first with carefully designed light mode, accessible contrast, responsive layouts, purposeful color, strong typography, consistent spacing, and real product states. Avoid generic template styling and decorative metrics.

## Behance research references
These are visual/IA references, not assets to copy:
- [Nexora Studio — Workflow Automation Dashboard](https://www.behance.net/gallery/253989239/Nexora-Studio-Workflow-Automation-Dashboard): dark developer dashboard, integrations, API keys, activity and sidebar structure.
- [Supabase SaaS Dashboard UI/UX Case Study](https://www.behance.net/gallery/250637633/Supabase-SaaS-Dashboard-UIUX-Case-Study): developer-centric command-center aesthetic, precise data presentation and restrained cyan accents.
- [SaaS Admin Dashboard UI/UX](https://www.behance.net/gallery/240090681/SaaS-Admin-Dashboard-UIUX): admin information architecture, security states, dark/light mode.
- [SaaS Dashboard UI for Web App](https://www.behance.net/gallery/242344499/SaaS-Dashboard-UI-for-Web-App-Webflow-Developer): clean sidebar and metric hierarchy.
- [AI Governance SaaS UI/UX — Tecbe](https://www.behance.net/gallery/231415551/AI-Governance-SaaS-UIUX-Design-Tecbe-Platform): secure AI-tool management context.

## Planned application surfaces
1. Auth: polished login/signup, clear credential-safety explanation, responsive.
2. App shell: persistent navigation, workspace identity, account/logout, responsive mobile navigation.
3. Overview: real counts from existing data only, proxy list with status, host, creation/last-use context where available, useful empty state.
4. Create proxy: guided, trustworthy token-entry flow; explain host lock and encrypted storage; honest progress/error states; one-time key and SKILL download result.
5. Proxy detail: overview, endpoint/copy affordance, status control, credential/key history, recent request activity, destructive actions with confirmation.
6. Request activity: readable request table and useful empty state; no invented request content or unsupported analytics.
7. Responsive and accessible states: keyboard focus, semantic labels, reduced-motion, narrow screens, loading, empty, error, disabled and confirmation states.

## Functional boundaries
- Preserve existing server-side token encryption and proxy-key hashing.
- Never expose or log upstream token values.
- Never use real customer tokens in CI.
- Do not claim that the proxy was verified against an upstream provider unless a disposable test token is explicitly available and the test is safe.
- The owner will perform the final real-token / AI-agent integration test.
- CI should verify UI and application behavior with dummy data and no database/provider credentials.
- Use Playwright for browser-based UI smoke tests and screenshots. Validate screenshot artifacts and image files; do not treat a screenshot's existence alone as visual approval.

## Implementation sequence
1. Establish this plan and tracker; create an isolated feature branch.
2. Build design tokens, typography, application shell, reusable primitives.
3. Redesign dashboard, proxy creation, proxy detail, and auth surfaces.
4. Add/upgrade Playwright CI: lint, production build, browser smoke tests, responsive checks, screenshot artifacts and image validity checks.
5. Inspect CI screenshots at desktop and mobile sizes; fix regressions and update tracker.
6. Document what CI did and did not test; leave real upstream token and agent handoff verification to the owner.

## Out of scope
- Reworking proxy transport, encryption, auth architecture, DB schema or production secrets.
- Agent handoff verification and upstream credential validation without an owner-supplied disposable credential.
- Fake usage numbers, fake request activity, or misleading health indicators.
