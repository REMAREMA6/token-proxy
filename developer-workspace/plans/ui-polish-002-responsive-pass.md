# Token Proxy — UI Polish & Responsive QA Plan

Status: In progress
Branch: `ui-polish-002-responsive-pass`
Base: `main`
Scope: Refine the existing visual system without changing product behavior or the approved dark developer-workspace direction.

## Audit of the previous browser evidence
The previous Playwright artifact was downloaded and visually inspected directly. It contained eight screenshots: login, dashboard, token setup and proxy detail at 1440px and 390px. The screens rendered without broken images or horizontal overflow, but the inspection showed that many secondary labels and table details were visually undersized. The earlier test matrix also did not cover tablet, compact phones, wider phones, laptop widths or large desktop widths.

## Design references
- [Supabase SaaS Dashboard UI/UX Case Study](https://www.behance.net/gallery/250637633/Supabase-SaaS-Dashboard-UIUX-Case-Study): restrained developer-centric dark surfaces, clear information hierarchy and precise data presentation.
- [Enterprise Design System — SaaS Platform](https://www.behance.net/gallery/243340343/Enterprise-Design-System-SaaS-Platform-Case-Study): consistent typography, spacing tokens, responsive grids and component states.
- [NOVA AI Design System — Enterprise SaaS UI Kit](https://www.behance.net/gallery/251051503/NOVA-AI-Design-System-Enterprise-SaaS-UI-Kit): legible type scale, intentional 8-point spacing, touch target guidance and desktop/tablet/mobile component consistency.

These are visual references for hierarchy and systems thinking, not assets or layouts to copy.

## Refinement principles
1. Improve readability by raising the minimum size of secondary labels, helper copy, table metadata and form controls.
2. Keep primary and secondary actions visually balanced: stronger text legibility with restrained button height and padding.
3. Maintain consistent spacing and hierarchy across dashboard, form, detail and authentication screens.
4. Check compact phone, standard phone, wide phone, tablet, laptop, desktop and wide desktop widths.
5. Treat screenshots as review evidence, not just generated artifacts. Inspect the rendered pages and correct visible defects before calling the pass complete.

## Validation matrix
- 360 × 800 — compact phone
- 390 × 844 — standard phone
- 430 × 900 — wide phone
- 768 × 1024 — tablet
- 1024 × 900 — laptop / compact desktop
- 1440 × 1000 — desktop
- 1920 × 1080 — wide desktop

Capture login, dashboard, token setup and proxy detail at each viewport. Check overflow, image loading, key content visibility, screenshot integrity and mobile navigation behavior. No real upstream credentials or provider requests are used.
