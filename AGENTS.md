<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# OUTTHERE engineering guide

OUTTHERE turns an intention into a visual discovery journey and an editable, evidence-backed outcome. Travel is one demo domain, not a special case in the architecture.

## Architecture and ownership

Next.js App Router, TypeScript, Tailwind CSS, Motion, and browser-local projects. The flow is: interpret intent → plan discovery → retrieve genuine Oriane results → analyze and cluster evidence → rank and react → build an editable outcome. See [ARCHITECTURE.md](ARCHITECTURE.md) for boundaries and API contracts.

| Workstream | Exclusive implementation paths |
| --- | --- |
| A — Design and frontend | `app/` excluding `app/api/`, `components/`, `styles/`, `DESIGN_REFERENCES.md`; Mobbin research, onboarding, preferences, discovery, project and outcome UI |
| B — Oriane and content intelligence | `lib/oriane/`, `lib/discovery/`, `ORIANE_INTEGRATION.md`; search planning, retrieval, provenance, relevance, clustering, spending controls |
| C — Intent and outcomes | `lib/intent/`, `lib/ranking/`, `lib/outcome/`, `lib/projects/`; goal decomposition, dynamic preferences, reactions, ranking, outcome data operations, persistence |
| D — Integration, testing and deployment | `lib/contracts/`, `app/api/`, root config, integration/browser tests, release and demo docs; owns cross-workstream changes |

Branch off the shared foundation; use `devin/<unix-timestamp>-<workstream>` for independent branches. Don't edit another workstream's files. Propose shared contract changes to the integrator before implementing them.

## Local commands

`npm ci` installs locked dependencies. Run `npm run dev` for development. Before handoff run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. Use the real browser for primary journey checks; a successful build is not enough.

## Release acceptance (brief §18)

- A first-time user can express an intention; the app interprets it correctly and adapts its preference controls.
- Oriane performs genuinely relevant searches. Videos are contextually relevant, real, and correctly attributed.
- Users can inspect and react to content; reactions change subsequent discovery or ranking.
- Users can request alternative perspectives.
- The app builds an appropriate editable outcome, with supporting social evidence retained on outcome items.
- Two different intentions produce meaningfully different experiences.
- Projects persist after refresh; mobile and desktop journeys work.
- Error and empty states work, API spending is controlled, no secrets are exposed, and no fabricated content is shown.
- The production build passes and the primary experience is tested in a real browser.
