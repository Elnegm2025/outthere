# Oriane integration

The [official REST reference](https://connect.oriane.xyz/rest/docs) exposes OpenAPI 3.0.0 in the Scalar `content` object. Its API version, endpoint definitions and schemas matched the CASEFILE snapshot copied for OUTTHERE when rechecked on December 12, 2026. All requests authenticate server-side with a Bearer credential.

| Authenticated check | Observed result |
| --- | --- |
| `GET /rest/workspace?projection=basic` | HTTP 200 with string `data.id`; `req_2igDoo7tBjEgWrWsiXJcU5kWOjTE`. |
| `GET /rest/wallet?projection=default` | HTTP 200 with matching `workspaceId`, numeric `allowanceBalance` and `extraBalance`; `req_fAPfIZPzpbIqp98cDovQGrbJf7gQ`. |
| `GET /rest/wallet/pricing` | HTTP 200 with `reason`, `unit` and `credits`; `req_h1CnCmqwkqpEn6pQY6DSJ7Q04sPd`. |

Verified at 2, 24 and 48 credits per returned basic, default and full search row, respectively, and 2 credits per text asset. All runtime reservations use current prices, not these figures.

`POST /rest/contents/search` returns indexed rows with `metadata.requestId` and `creditsConsumed` (live 200 and 206). Caption phrase lookup uses `filters.caption.includesExactly.values`; an asset created by `POST /rest/assets` feeds `filters.visualSimilarity.includes.values: [{ assetId }]` with `sort=visualSimilarity:desc`. The full shortlist filter is `filters.id.includes`, using Oriane IDs, not platform IDs. The live semantic verification took about 36 seconds. Full records can include captions, transcripts, timed transcript chunks, OCR and timestamped frames; those fields can also be null or empty. The app never estimates missing creator, date or view counts. It derives official YouTube and TikTok player and original URLs from validated identifiers; Instagram is excluded rather than guessing shortcodes. Source excerpts and observations are not independent verification. Same-topic comparisons require a different creator and different source details; absent or conflicting perspectives are not manufactured.

## Cache, live access and limits

- With live disabled, requests only use matching genuine cached rows. The deployed seed includes 37 full records. Cache hits retain the original Oriane request ID and source timestamp and report `mode: "cache"`; results fetched during the current request report `mode: "live"`. Exact searches also use a 30-minute in-process front cache (72 entries) with in-flight deduplication. Failed requests do not populate the cache. Seeded evidence is deliberately reusable only when it substantively matches the requested task. Unsupported cache-only intentions return an empty collection.
- Paid calls are off by default: the client and seed CLI require the exact value `ORIANE_LIVE_ENABLED=true` and a positive integer `ORIANE_CREDIT_CEILING` (unset or 0 allows no spend). With Redis credentials configured, local runtime, seed CLI, and Vercel all use the same shared ledger. Partial or invalid Redis configuration fails closed. Servers on Vercel or AWS Lambda never use the file ledger. For local-only spending with no Redis configuration, set `ORIANE_LIVE_LEDGER` to the absolute path of an existing, private, persistent JSONL file. The ceiling counts ledger reservations, not the remote wallet's historical transactions.
- Local runtime additionally requires `ORIANE_API_KEY`, `ORIANE_SINGLE_PROCESS_LIVE=1` and a private `ORIANE_LIVE_ACCESS_TOKEN` of at least 24 characters, supplied as `Authorization: Bearer <live-access-token>` only to OUTTHERE. Do not ship the token to public clients. Default local limits are 320 credits per request and, in file-ledger mode, 1,000 per token lifetime. File-ledger mode allows one authorized local request at a time and up to four starts per minute. Redis mode shares the global concurrency limit with Vercel.
- Before a billable POST, current wallet and pricing are checked and maximum cost is reserved on the persistent ledger. The local ledger counts reservations across all tokens and seed runs. Missing or malformed ledgers, or an unavailable ledger lock, fail closed. The local ledger does not refund reservations. If a crash leaves a `.lock` file alongside the ledger, verify all writers are stopped before removing only that lock, never the ledger.
- Requests run at most three at a time: check genuine cache coverage first; then run up to six caption searches (four basic rows each), at most two semantic searches (four basic rows each plus one text asset) for tasks still short on evidence, and at most one full projection for the best three distinct uncovered IDs. Default projection is not used. Each call has a 12-second timeout (45 seconds for semantic search) and shares a 65-second total deadline; no billable call retries. A semantic score is only a lead, never evidence of relevance. Rows without substantive text evidence are omitted. Every successful search snapshot, including unselected basic rows, retains its request ID and retrieval timestamp in the bounded warm-process cache. The response includes timings for completed operations and explicitly skips source-specific perspectives unless the user separately requests Reality Check.

**Estimated maximum for a new, uncached intent:** `6 × 4 × 2 + 2 × (2 + 4 × 2) + 3 × 48 = 212 credits` at the verified prices (basic/default/full: 2/24/48 credits per returned row; text asset: 2 credits). A cache-covered request costs 0, and a request with no shortlist reserves at most 68. Actual cost can be lower when Oriane returns fewer rows; the ledger always reserves the maximum at current prices.

### Public Vercel live mode (off unless configured)

Provision a dedicated **Upstash Redis free-tier database from the Vercel Marketplace**. Its HTTPS REST API and atomic Lua scripts share counters and leases across stateless Vercel functions. Vercel Blob can retain snapshots but isn't a transactional reservation store; Edge Config is for read-heavy configuration, not hot-path transactional writes. Monitor cache size and command use against the free-tier quota.

| Vercel variable | Value |
| --- | --- |
| `ORIANE_LIVE_ENABLED` | Leave unset until approved; exact `true` enables live mode when the shared store is configured. |
| `ORIANE_API_KEY` | Server-only Oriane workspace credential. |
| `ORIANE_CREDIT_CEILING` | `6000` total credits for the lifetime of the shared public ledger. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Server-only Upstash HTTPS REST URL and write token from Marketplace. `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are accepted aliases. |
| `ORIANE_REDIS_PREFIX` | Optional, defaults to `outthere:oriane:v1`. Keep identical in any preview and production deployments sharing the 6,000-credit budget. |
| `ORIANE_REQUEST_CREDITS` | Optional, defaults to 212 public credits per request; positive integer below 3,000. |
| `ORIANE_IP_REQUESTS_PER_MINUTE` | Optional, defaults to 3; range 1–60 live starts per minute per IP. Uses Vercel's platform-provided `x-vercel-forwarded-for`, not client credentials. |
| `ORIANE_GLOBAL_CONCURRENCY` | Optional, defaults to 1; range 1–4 live requests across all instances. |

Initialize the non-expiring ledger hash once from the Upstash console: `HSETNX {outthere:oriane:v1}:ledger total 0` for a **new** ledger only, or substitute the existing total if migrating. Do not delete, expire, evict, rotate or reset that key while the cap applies. Use the same Redis store and prefix for every writer to the shared budget. No access-token header, file ledger or single-process flag is needed on Vercel. Missing configuration, missing ledger and store failure prevent paid calls.

Before enabling any writer, pin the intended cap with `HSETNX {outthere:oriane:v1}:ledger ceiling 6000` if the field does not exist. Otherwise, the first writer initializes it from its environment. Subsequent writers can lower the stored ceiling but cannot raise it by changing their environment.

The Redis lease expires after 90 seconds. Before a billable POST, the Lua script verifies its lease and atomically reserves the maximum cost; the same persistent total includes both settled spend and outstanding reservations. A validated Oriane receipt with an integer `creditsConsumed` between zero and the reserved limit settles that reservation once, returning the difference to the ledger. Unknown spend (timeouts, errors or missing/unusable receipts) stays reserved; no billable retries. The per-request cap remains conservative even after a refund. The API exposes `liveAvailability: { reason, message }` when live work is limited, and returns relevant cached evidence or an honest empty collection instead.

All successful query snapshots, including empty results and rows not shortlisted, are written to the same Redis database with original request IDs and retrieval times; completed retrievals can be replayed from a cold instance before acquiring a live lease. Cache hits do not debit credits or use a rate/concurrency slot. Per-content aliases retain live evidence for Reality Check from another instance. If a successful fetch cannot be persisted, the current response can still show that evidence and disables further paid misses in that request; the cache write failure is surfaced as unavailable. Monitor the store and keep the cache non-expiring if repeat searches must remain free.

## Reproducible demo seed and spending

`lib/cache/seed.json` contains the public fields retained from genuine Oriane full projections, with original response metadata and no profile email fields. `lib/discovery/engine.test.ts` and `lib/oriane/client.test.ts` replay these recordings. To deliberately extend the cache, run `node scripts/seed-oriane.mjs --spend [lane]` from the repo root with `ORIANE_API_KEY` and the paid-call switch, ceiling and shared ledger described above. The CLI verifies workspace, wallet and pricing first, does not retry billable calls, and keeps a separate seed audit log and cap in `.git/oriane-seed-ledger.jsonl` (or `ORIANE_SEED_LEDGER`; set it explicitly in a Git worktree). Preserve both ledgers between seed runs; start only one seed process at a time. Live seed preflight request IDs: `req_XA0SWNrjSOink3d2bKThS8Gsz1Ox`, `req_fAPfIZPzpbIqp98cDovQGrbJf7gQ`, `req_lEQqvOkZCq7owhe4hPb2ouqMphmm`.

To track the wallet without enabling paid calls, run `npm run oriane:balance` with `ORIANE_API_KEY` in the process environment. It makes one free wallet GET and prints and appends a dated record to the local, gitignored `.oriane-balance.jsonl`. Lockdown baseline: **18,564 allowance credits, 0 extra** (`req_sc2XOg5nRwCe1nk5I521ejJvtojE`). Balance snapshots are not a transaction history and can reflect other apps sharing the wallet.

| Paid operation | Request ID | Credits |
| --- | --- | ---: |
| Verify caption phrase | `req_dLAG5fxUl0weguQV0iN1wWmwHqnR` | 2 |
| Verify text asset | `req_NcVg6SkaSlqylz0453pgbbea7Twd` | 2 |
| Verify semantic search | `req_CfRB0TEqIOU8ekMCymfmBOqwHJ28` | 4 |
| Verify exact-ID full projection | `req_dd5Dc1nTUHB3CfYqyCgJhKPKkAuV` | 48 |
| Bali food — basic / full | `req_c3reZmBtEl6GVngery2uALwmjDOe` / `req_bQvJa443CvnhdzBmaKdG7pBMaomg` | 40 / 240 |
| Bali nightlife — basic / full | `req_opM3FBg1RX7vLJxSU6n0NFy5EW5f` / `req_DZL0x8uUuknnMTtJoyz7cR78ZREq` | 40 / 240 |
| Bali areas and travel tips — basic / full | `req_IZHZ2elAYi2EdmOT9z5zeYwT7WU0` / `req_niKcmf3Hf5RV2SZExIiDzMYu6JFT` | 40 / 240 |
| Canggu — basic / full | `req_7KhQq4vt8FN7zULO016KZn4cBZ5n` / `req_QMy8YcIr2IDGrRBPD2TIypdxfbWY` | 40 / 144 |
| Japandi home — basic / full | `req_VTiteVm6ecSiCEtqpV1UpqDxRIrV` / `req_j22C0uu8k2I468my7i7C5BoYvq2F` | 32 / 240 |
| Japandi alternatives — basic / full | `req_L70kCe8TNzxmtLOQJujdrbwN8G7I` / `req_JccRNFWi8nuvlZaH3Cd2tRR5rUAf` | 10 / 192 |
| Date night activities — basic / full | `req_NTcq138vj4ZEKKTFutzJrkOIh4WB` / `req_oeXHjtRd8ovAWum3a3sTJkAbC6vh` | 40 / 240 |
| Date-night personal style — basic / full | `req_NplUes2Y1iQibtCCv9WdTxQ7DIIb` / `req_48dXhLKrirwb4SDAIeTvsh3f1kZW` | 40 / 240 |
| **Total Oriane-reported** | **56 verification + 2,058 seed; 2,152 maximum reserved** | **2,114** |
