# Project workflow

- Frontend lives in `miniapp`: React 18, TypeScript, Vite, Tailwind 4. Preserve the existing characters, artwork and mobile layout.
- From `miniapp`, run `npm.cmd test` (Node 24+ native TypeScript support) and `npm.cmd run build` after changes. Tests use Node's built-in test runner; no new test dependency is needed.
- `miniapp/browser-qa.mjs` exports a Playwright-compatible scenario for the installed browser-automation skill runner (`--script`). Start Vite before running it. It uses only synthetic data in the runner's temporary browser profile, tests storage migration, reducer invariants, finance and narrow layouts. `qa-*.png` screenshots are generated, not source assets.
- State is local-only under `mewego-state-v1`. Preserve history, money and revisions during migration. Local state is not payment authorization or server persistence.
- Legal v3 is an unpublished draft. Do not publish it as accepted terms, collect legal consents against it, or enable health modules before approval.
- Preserve local test access until an explicitly approved server/payment integration replaces it. Real Telegram digital payments require an approved Stars price; do not route around Stars via a RUB checkout.
- Content v2 CSV files are archived source material, not active runtime content. Await actual v3 library/event-contract files and editorial approval; do not relabel v2 records as v3.
