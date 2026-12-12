# OUTTHERE

**Whatever you're looking for, find it through real people.**

Social feeds are designed to hold your attention, not help you accomplish a goal. OUTTHERE starts with what you want to do, finds relevant creator posts, and turns those sources into an editable plan you can use.

**[Watch the 90-second demo video](https://outthere-gules.vercel.app/outthere-demo.mp4)** · **[Try the live demo → outthere-gules.vercel.app](https://outthere-gules.vercel.app/)** · Built for **Gather the Feeds** — Cognition, Oriane, and Mobbin.

**Intent → Understand → Discover → Watch → React → Compare → Refine → Outcome**

Type a goal. OUTTHERE extracts what it already knows and asks only for useful gaps. Watch discoveries with visible attribution, react to change the ranking, and open **Reality Check** to compare different perspectives when supported by the sources. Then edit an outcome whose items link back to the posts that informed them.

## Try these journeys

| Intent | What OUTTHERE creates | Screenshots |
| --- | --- | --- |
| “I want five days in Bali for local food and nightlife” | Travel preferences and a five-day itinerary | [Desktop](docs/screenshots/bali-desktop.jpg) · [Mobile](docs/screenshots/bali-mobile.jpg) |
| “I want a Japandi bedroom makeover” | Design preferences and a mood board | [Desktop](docs/screenshots/japandi-desktop.jpg) · [Mobile](docs/screenshots/japandi-mobile.jpg) |
| “Plan a creative date night with dinner and an activity” | Occasion preferences and an experience plan | [Desktop](docs/screenshots/date-night-desktop.jpg) · [Mobile](docs/screenshots/date-night-mobile.jpg) |
| “I want to learn how to make authentic Japanese ramen at home.” | Cooking-specific questions and a learning journey | Custom intent; original live Oriane records can be replayed from cache |

The examples are starting points, not separate flows. Custom prompts use the same interpreter, planner, evidence pipeline, and outcome builder.

## Oriane: from search result to usable evidence

- **Retrieve cheaply first.** The server checks genuine recorded evidence and reusable search snapshots first. On a miss, `POST /rest/contents/search` retrieves basic rows by caption match. When visual retrieval is needed, `POST /rest/assets` creates a text asset for similarity search. Only shortlisted Oriane IDs get full projections for richer captions, transcripts, frames, or on-screen text where available.
- **Keep sources traceable.** Posts show creator, platform, date, views, and an original link. Provenance keeps the original Oriane request ID and retrieval timestamp; a result is marked **Live** when freshly retrieved and **Cached** when replayed. View counts are attribution, not a quality score.
- **Control spend.** Paid retrieval is off by default. The production demo has bounded live retrieval enabled with a **6,000-credit ceiling** and shared **Upstash Redis** cache and ledger. The server checks wallet and pricing, reserves the maximum atomically before each paid call, and refunds confirmed unused credits. Per-IP and concurrency limits apply. Cache hits do not debit credits. The Oriane key stays server-side.

## Design and architecture

Mobbin research informed concrete choices: Partiful's editorial cards and project-specific themes, Airbnb's scannable filters, TikTok's vertical player and reaction feedback, and Pinterest's visual boards. [See the referenced flows and adaptations](DESIGN_REFERENCES.md).

```mermaid
flowchart LR
  UI["Next.js UI"] --> I["Intent, preferences, discovery plan"]
  I --> D["Server discovery and Reality Check"]
  D --> C["Seed and Upstash cache"]
  D -->|"Paid cache miss only"| L["Atomic Upstash credit ledger"]
  L --> O["Oriane search and visual assets"]
  O --> C
  C --> E["Attributed evidence and ranking"]
  E --> B["Editable outcome and browser-local project"]
```

**Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, Motion, Vercel, Upstash Redis, Oriane REST, Vitest, and Playwright.

## Run and verify locally

Use Node.js 22 and npm. The checked-in seed works without credentials or paid calls.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To verify:

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:bundle
```

Tests cover intent extraction, attributed discovery and cache replay, spend controls, reactions, outcome editing, and API contracts. Playwright covers the three seeded journeys on desktop Chromium and Pixel 7 emulation; the bundle scan checks client assets for Oriane credential markers.

## Limits and further reading

Intent parsing is deterministic, not LLM-backed. A search can return no relevant results, and Reality Check cannot always find another perspective; creator statements are not independently verified facts. Projects are saved in the current browser, not synced across devices. The browser tests verify source links and metadata, not third-party video playback.

[Architecture](ARCHITECTURE.md) · [Oriane integration and spend controls](ORIANE_INTEGRATION.md) · [Design references](DESIGN_REFERENCES.md) · [Demo runbook and screenshots](HACKATHON_DEMO.md)
