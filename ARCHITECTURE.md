# OUTTHERE architecture

The App Router UI owns interaction state. API handlers orchestrate modules across the server boundary; only the server-side Oriane adapter may access the Oriane credential. Local project state is independent of the server and keeps the source records needed to resolve outcome citations.

| Contract file | Responsibility |
| --- | --- |
| `lib/contracts/intent.ts` | Open-ended domains, clarification choices, dynamic preference controls, discovery tasks and strategy |
| `lib/contracts/discovery.ts` | Normalized social metadata, provenance, evidence and claims, relevance and entities |
| `lib/contracts/project.ts` | Reactions, ranking signals, editable outcome model and local project snapshots |
| `lib/contracts/api.ts` | JSON request and response types |
| `lib/contracts/modules.ts` | Interfaces implemented by the workstreams |

## JSON API surface

All three operations are POSTs. Responses use `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. The foundation returns HTTP 501 with `not_implemented`; it does not fetch content or make billable requests.

| Endpoint | Request | Success data |
| --- | --- | --- |
| `/api/intent` | `IntentRequest`: raw text, optional clarification answers | `IntentResult`: structured intent and preference controls |
| `/api/discover` | `DiscoverRequest`: intent, preferences and optional reactions | `DiscoverResult`: executed plan, genuine content, analysis, clusters and ranking |
| `/api/reality-check` | `RealityCheckRequest`: intent, selected content ID and optional entity ID | `RealityCheckResult`: comparison status, supported claims and evidence sources; absence of conflicting evidence is explicit |

Intent interpretation proposes goal-specific tasks; discovery planning turns them into bounded, executable Oriane searches. Treat request JSON as untrusted at the route boundary; types alone do not validate it. No path may enable anonymous billable usage. An authorized, cache-first path must check the wallet and pricing and enforce request, rate, concurrency and credit limits before connecting these stubs to live retrieval.

Persist the discovery content along with the project so that item and task references survive refresh. Do not use view count as a reliability signal. Preserve original request IDs on cache hits, mark the cache result accurately, and represent absent media or evidence as unavailable instead of synthesizing substitutes.
