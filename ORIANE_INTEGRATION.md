# Oriane integration (foundation draft)

The [official REST reference](https://connect.oriane.xyz/rest/docs) embeds an OpenAPI document in the Scalar `content` object. The server-only client and generated schema in `lib/oriane/` reuse CASEFILE's implementation and snapshot types (Oriane API version 0.0.1).

## OUTTHERE verification

Authenticated read-only checks against `https://connect.oriane.xyz` on 2026-12-12 used a server-side Bearer token. No billable calls were made and no account IDs or balances are recorded here.

| Endpoint | Live result |
| --- | --- |
| `GET /rest/workspace?projection=basic` | HTTP 200; `data.id` is a string. |
| `GET /rest/wallet` | HTTP 200; default projection includes string `id`, `workspaceId`, `allowanceRenewalFrequency`, `allowanceBalanceNextRenewalAt` and numeric `allowanceBalance`, `allowanceBalanceCapacity`, `extraBalance`, `extraBalanceCapacity`. The balances are flat within `data`, not nested in separate allowance and extra objects. This matches the generated default projection; the basic projection in the spec carries IDs only. |
| `GET /rest/wallet/pricing` | HTTP 200; `data[]` with string `reason` and `unit` and numeric `credits`. |

All three responses also have a `metadata` object with `requestId`, `executionTime` and `timestamp`.

| Price reason | Verified credits |
| --- | --- |
| `search_contents_basic` | 2 per row |
| `search_contents_default` | 24 per row |
| `search_contents_full` | 48 per row |
| `create_asset` | 2 per call |

## Previously observed in CASEFILE; not exercised by OUTTHERE yet

- `POST /rest/contents/search` supports 200 and 206 responses with `data.results` and `metadata.requestId`; query parameters include `projection`, `limit` and `sort`.
- Search bodies use `operator` and `filters`; caption phrase search uses `filters.caption.includesExactly.values`. Text-to-visual search creates a text asset via `POST /rest/assets`, then searches `filters.visualSimilarity.includes.values: [{ assetId }]` with `sort=visualSimilarity:desc`.
- Content rows carry Oriane and platform IDs, creator handle and display name, publication time, views and thumbnail. Some values can be null. Default/full media can carry transcripts and on-screen text, and full media can carry timestamped frames. Normalize actual metadata; do not invent missing fields. The search response doesn't provide official player URLs directly.
- The reused client reserves the upper-bound row cost against the current pricing schedule, caps requests, times out, and never retries a billable POST. This foundation does not wire the client to any route. Before live use, verify wallet balance, deduplicate requests, enforce bounded concurrency and rate limits, cache genuine results, and restrict billable access to authorized users. Do not use semantic similarity alone as evidence that a video supports a claim.
