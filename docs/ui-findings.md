# Problems found: Token Proxy

ISO 9241-210:2010, 6.5. Template from REMAREMA6/design-system.

- Method: inspection only, no user testing, so **the design is not accepted** (design-system `docs/steps.md`).
- Who checked, and on what devices: Claude, headless Chromium at 1280×800 and 390×844, axe-core 4, on a local copy with a stand-in provider.
- Rules checked against: WCAG 2.2 A/AA, Nielsen's 10 heuristics, tap targets ≥ 24px.

| No. | Where | Problem | Rule or requirement broken | Severity | Proposed fix | Fixed and checked again |
|---|---|---|---|---|---|---|
| 1 | About, Privacy, Terms | Near-white text on cream: unreadable (contrast 1.1:1) | WCAG 1.4.3 | 4 | Use the app's text colours | Yes |
| 2 | Headings, focus ring | Orange on cream 2.79:1 | WCAG 1.4.3, 1.4.11 | 2 | Darker orange | Yes |
| 3 | Text fields | Border barely visible | WCAG 1.4.11 | 2 | Darker border | Yes |
| 4 | Login on phones | No level-one heading | WCAG 1.3.1; axe best practice | 1 | Card title is the h1 | Yes |
| 5 | Empty Services and Activity | Heading level skipped | WCAG 1.3.1; axe best practice | 1 | h2 | Yes |
| 6 | Back links, tick boxes, row arrow | Under 24px | WCAG 2.5.8 | 2 | At least 24px | Yes |
| 7 | All pages | No skip link; same or missing page titles | WCAG 2.4.1, 2.4.2 | 2 | Added | Yes |
| 8 | Services | Wall of "new service" buttons | Nielsen 8, minimalist design | 2 | One "New service" menu | Yes |
| 9 | Header, forms | "Add token" and "New proxy" named the same action differently | Nielsen 4, consistency | 2 | "Add token" everywhere | Yes |
| 10 | Home, token pages | The saved thing is called both "token" and "proxy" | Nielsen 2 and 4 | 2 | Pick one word; needs the owner's choice | No |

## Not checked

- Testing with users.
- A real screen reader, and keyboard-only use of every screen.
- The helper chat panel while open.
- Real provider sign-in screens.
