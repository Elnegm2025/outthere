# OUTTHERE

Whatever you're looking for, find it through real people.

OUTTHERE turns a natural-language goal into a visual discovery journey and an editable outcome grounded in genuine social content. Travel, interior design, and lifestyle are the first demo journeys; the architecture is not travel-specific.

**Try it:** [outthere-gules.vercel.app](https://outthere-gules.vercel.app/)

| Try this intent | What you get |
| --- | --- |
| I want five days in Bali for local food and nightlife | Travel preferences and a five-day itinerary |
| I want a Japandi bedroom makeover | Design preferences and a mood board |
| Plan a creative date night with dinner and an activity | Occasion preferences and an experience plan |

Discovery shows the creator, platform, date, views, original link, and Cached or Live label. Reactions change ranking, Reality Check compares what other sources actually say when there is enough evidence, and outcome items link back to supporting posts. Projects, reactions, and saved posts stay in the current browser.

## Local development

Requirements: Node.js 22 and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No credentials are needed for cache-backed discovery.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:bundle
```

The browser suite runs the three cache-backed journeys in desktop Chromium and Pixel 7 emulation. See the [demo runbook and evidence](HACKATHON_DEMO.md), [architecture](ARCHITECTURE.md), and [Oriane integration notes](ORIANE_INTEGRATION.md).

## Release limits

- Public Vercel discovery is cache-only. The seed has 37 recorded, attributable Oriane posts; searches outside its coverage can return no matches. Oriane reported **2,114 credits** for the original verification and seed generation, not for demo playback.
- Live search requires controlled single-process hosting, a server-side `ORIANE_API_KEY`, a private live access token, and a persistent budget ledger. Never put either secret in client code. The [Oriane notes](ORIANE_INTEGRATION.md) document the setup.
- Intent interpretation is deterministic, not LLM-backed. Source links and metadata are checked; third-party embed playback was not tested for this release.
- The browser's **Refresh outcome** retains tracked edits. Preserving deletion and reorder through the separate `/api/outcome` refinement path remains a follow-up.
