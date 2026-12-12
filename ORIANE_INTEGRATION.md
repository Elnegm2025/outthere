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

- Anonymous requests use matching genuine cached rows only. The deployed seed includes 37 full records. Cache hits retain the original Oriane request ID and source timestamp and report `mode: "cache"`; results fetched during the current request report `mode: "live"`. Exact live search keys are cached in process for 30 minutes (72-entry limit), with in-flight deduplication. Failed requests do not populate the cache. Seeded evidence is deliberately reusable only when it substantively matches the requested task. Unsupported cache-only intentions return an empty collection.
- Live mode is for controlled, single-process Node hosting, not anonymous browsers or serverless. To enable it, set `ORIANE_API_KEY`, `ORIANE_SINGLE_PROCESS_LIVE=1`, a privately distributed `ORIANE_LIVE_ACCESS_TOKEN` (24 characters minimum), and `ORIANE_LIVE_LEDGER` to the absolute path of an existing, private, persistent ledger file. Send `Authorization: Bearer <live-access-token>` only to OUTTHERE. Do not ship this token to public clients. Automatic Vercel/AWS Lambda live access is disabled: an instance-local meter cannot enforce a cross-instance cap. Multi-process hosting would require an atomic shared credit ledger.
- The authorized token represents one spending session. The default limits are 320 credits per request and 1,000 per token lifetime (`ORIANE_REQUEST_CREDITS` and `ORIANE_SESSION_CREDITS` may be lowered or set below 3,000). One authorized request may run at a time, up to four starts per minute. Before any billable POST, the client checks that the workspace, wallet balance and pricing agree and reserves the maximum possible cost both in the request meter and on the persistent ledger. Reservations are never refunded on network errors or partial responses; a missing or corrupt ledger fails closed. Never delete the ledger to extend an active token's session.
- Requests run at most three at a time: up to six caption task searches, up to three semantic task searches, then one full projection for up to four distinct IDs. Each call has a 12-second timeout (45 seconds for semantic search) and shares a 65-second total deadline; no billable call retries. A semantic score is only a lead, never evidence of relevance. Rows without substantive text evidence are omitted. The shared JSON contract returns the completed plan and results, not intermediate streamed progress.

## Reproducible demo seed and spending

`lib/cache/seed.json` contains the public fields retained from genuine Oriane full projections, with original response metadata and no profile email fields. `lib/discovery/engine.test.ts` and `lib/oriane/client.test.ts` replay these recordings. To deliberately regenerate or extend the cache while authorized, run `node scripts/seed-oriane.mjs --spend [lane]` from the repo root with `ORIANE_API_KEY` in the process environment. The script verifies workspace, wallet and pricing first, does not retry billable calls, and records reservations and returned spend/request IDs in `.git/oriane-seed-ledger.jsonl` (or `ORIANE_SEED_LEDGER`). Preserve that ledger between seed runs; start only one seed process at a time. Live seed preflight request IDs: `req_XA0SWNrjSOink3d2bKThS8Gsz1Ox`, `req_fAPfIZPzpbIqp98cDovQGrbJf7gQ`, `req_lEQqvOkZCq7owhe4hPb2ouqMphmm`.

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
