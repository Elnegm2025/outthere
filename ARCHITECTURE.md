# OUTTHERE architecture

The App Router UI owns interaction state. Server route handlers interpret intent and orchestrate discovery and comparisons. The browser also uses the shared ranker and outcome builder so reactions and board edits work against retained evidence without buying new results. Only the server-side Oriane client and its live-access gate read the Oriane credential.

| Contract file | Responsibility |
| --- | --- |
| `lib/contracts/intent.ts` | Open-ended domains, clarification choices, dynamic preference controls, discovery tasks and strategy |
| `lib/contracts/discovery.ts` | Normalized social metadata, provenance, evidence and claims, relevance and entities |
| `lib/contracts/project.ts` | Reactions, ranking signals, editable outcome model and local project snapshots |
| `lib/contracts/api.ts` | JSON request and response types |
| `lib/contracts/modules.ts` | Interfaces implemented by the workstreams |

## JSON API surface

All operations are POSTs. Responses use `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. Invalid bodies are rejected at the route boundary.

| Endpoint | Request | Success data |
| --- | --- | --- |
| `/api/intent` | `IntentRequest`: raw text, optional clarification answers | `IntentResult`: structured intent and preference controls |
| `/api/discover` | `DiscoverRequest`: intent, preferences and optional reactions | `DiscoverResult`: executed plan, genuine content, analysis, clusters and ranking |
| `/api/reality-check` | `RealityCheckRequest`: intent, selected content ID and optional entity ID | `RealityCheckResult`: comparison status, supported claims and evidence sources; absence of conflicting evidence is explicit |
| `/api/outcome` | Project snapshot, optional ranking and refinement note | Rebuilt outcome, ranking and adaptation summary |

## Intent, retrieval, and spend

The deterministic interpreter classifies the prompt, extracts constraints and preferences, and proposes tasks and a domain-specific outcome type. The planner bounds and deduplicates work. Discovery matches relevant Oriane records; it doesn't treat view counts as a quality or reliability signal. Evidence labels distinguish creator statements, observations and unavailable information. Reality Check can find different details from other creators without claiming independent verification or opposition.

The public deployment never runs live Oriane calls. Cache hits preserve the original request ID and retrieval timestamp and are labeled Cached; rows fetched during an authorized request are labeled Live. There is no synthetic fallback content. Controlled live use requires `ORIANE_API_KEY`, `ORIANE_SINGLE_PROCESS_LIVE=1`, a private bearer token via `ORIANE_LIVE_ACCESS_TOKEN`, and an existing persistent `ORIANE_LIVE_LEDGER`. The gate rejects anonymous and Vercel/Lambda live requests. The client verifies wallet and prices, reserves maximum cost before billable POSTs, and applies request, rate, concurrency, and credit caps. See [Oriane integration](ORIANE_INTEGRATION.md) for details and the **2,114-credit** seed and verification record.

## Persistence and outcomes

`OutthereProvider` subscribes to the shared `projectStore` and `profileStore`. Projects are versioned in browser storage under `outthere.projects`; the project ID in the URL lets a reload restore the feed from its saved records and reactions. Projects retain source records so section, item and task references remain resolvable. This is local persistence, not an account or cross-device sync.

The board keeps unsourced personal notes separate from evidence-backed items. Its local refresh reapplies tracked edits, deletions and ordering. The separate `/api/outcome` refinement path preserves custom content, but does not yet share the browser's deletion and ordering reconciliation. Third-party embed playback is untested for this release.
