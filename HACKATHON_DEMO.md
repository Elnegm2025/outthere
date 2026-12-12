# OUTTHERE — hackathon demo runbook

**Pitch:** Whatever you're looking for, find it through real people. OUTTHERE turns a natural-language intent into an editable plan backed by genuine social content.

**Production:** [outthere-gules.vercel.app](https://outthere-gules.vercel.app/) · [Deployment for `68b98d2`](https://vercel.com/elnegm2025s-projects/outthere/CCLMVbYSheRpa1CzZfJB7AQBap7X)

## Demo sequence

1. **Bali — itinerary.** Enter “I want five days in Bali for local food and nightlife.” Show the prefilled destination and trip length. Start Discovery and point out the creator, platform, date, views, original link, and **Cached** label. Reject the first post and reload to show the changed order persists. Open **Reality Check** to show attributed supporting posts, or point out the explicit unavailable state if the selected post lacks a comparison. In the itinerary, add an item with a supporting post, refresh the outcome, and reload to show the edit and evidence are retained.
2. **Japandi — mood board.** Start “I want a Japandi bedroom makeover.” Show the bedroom and design preferences, then contrast the mood board and its supporting posts with Bali's itinerary.
3. **Date night — experience plan.** Start “Plan a creative date night with dinner and an activity.” Show the occasion and vibe controls, then the experience plan with supporting posts.

The demo uses recorded Oriane evidence, not a fake feed or live search. Oriane reported **2,114 credits** across the original API verification and seed generation; anonymous playback incurs no Oriane spend. See [Oriane integration](ORIANE_INTEGRATION.md) for the spend ledger summary, [design references](DESIGN_REFERENCES.md) for the design adaptations, and [architecture](ARCHITECTURE.md) for integration details.

## Verification

| Journey | Desktop | Pixel 7 emulation |
| --- | --- | --- |
| Bali itinerary edit and source | [Screenshot](docs/screenshots/bali-desktop.jpg) | [Screenshot](docs/screenshots/bali-mobile.jpg) |
| Japandi mood board | [Screenshot](docs/screenshots/japandi-desktop.jpg) | [Screenshot](docs/screenshots/japandi-mobile.jpg) |
| Date-night experience plan | [Screenshot](docs/screenshots/date-night-desktop.jpg) | [Screenshot](docs/screenshots/date-night-mobile.jpg) |

Production Chromium acceptance: **6 passed**, with no console errors or uncaught page errors. The tests used the public deployment without live authorization and confirmed cached provenance. They inspect original links and attribution, not third-party player playback. The public bundle scan found no Oriane credential markers across six HTML routes and 23 referenced static assets.

Local release checks: lint, typecheck, and build passed; **60 unit tests** and **14 Playwright tests** passed. The local bundle scan found no Oriane credential markers in 37 static files.

```sh
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run test:bundle
```

Playwright defaults to a local production build on port 3100. Set `BASE_URL` to target a deployment. `npm run test:contract` runs only the API contract checks: invalid discovery and Reality Check requests plus one successful cached discovery. The bundle scan checks for the Oriane key name, a token-shaped credential, and the exact configured key if present; it does not print credential values.

## Known limits

- Public production is cache-only. Unsupported prompts can return no matches, and Reality Check may not have enough evidence. Controlled live use requires a server-side `ORIANE_API_KEY`, private bearer token, and budget ledger on single-process hosting; it is disabled on Vercel.
- Intent interpretation is deterministic. Third-party embed playback and authorized live retrieval were not part of this release verification.
- Browser outcome refresh retains tracked deletion and ordering. Applying the same behavior to the separate `/api/outcome` refinement path remains a follow-up.
