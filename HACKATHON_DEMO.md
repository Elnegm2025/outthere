# OUTTHERE — hackathon demo runbook

**Pitch:** Whatever you're looking for, find it through real people. OUTTHERE turns intent into an editable plan backed by genuine social content.

## Demo sequence

| Beat | Show | Evidence to capture |
| --- | --- | --- |
| Bali | Start fresh. Enter “Plan five days in Bali around beaches and local food.” Pick travel-specific preferences. | Intent and preference screens |
| Discover and refine | Open a relevant social video; show creator, platform, views, date and original link. React and show what changes. Use Reality Check; point out honest unavailability if no contrasting source exists. | Attributed video, changed order or retrieval, comparison and provenance |
| Outcome | Edit the itinerary, inspect an item's supporting source, and refresh to show the saved changes. | Outcome before/after and restored project |
| Japandi | Start “Redesign my apartment in Japandi style.” Compare its controls and editable mood board to Bali's. | Different preferences, sources and outcome format |
| Sponsor roles | Explain Oriane discovery and evidence, the design adaptations documented in `DESIGN_REFERENCES.md`, and the Devin workstreams. | Links to source docs and engineering handoff |

## Verification

```sh
npm ci
npx playwright install chromium
npm run build
npm run test:e2e
npm run test:bundle
```

The harness starts `next start` on port 3100. Set `BASE_URL` to check an already-running preview instead. `npm run test:contract` runs only HTTP contract checks. Contract checks send incomplete bodies to discovery and Reality Check so they do not intentionally trigger billable calls. The bundle scan checks the environment variable name, an Oriane-shaped token, and the exact configured credential when supplied via the server environment; it never prints the value.

Before recording, run the complete demo on mobile and desktop with authorized live or genuinely cached Oriane data. Record which mode was used. Repeat with empty or unavailable data and confirm the app explains the state without fabricating a result.

## Release evidence

- Preview URL: pending
- Production URL: pending validation
- Browser runs and commit SHA: pending integrated journey
- Screenshots (mobile and desktop): pending
- Backup recording: pending
- Known limitations: the acceptance specs remain skipped until the corresponding product flows are integrated.
