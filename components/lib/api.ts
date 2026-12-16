import type {
  ApiResponse, DiscoverRequest, DiscoverResponse, IntentRequest, IntentResponse,
  RealityCheckRequest, RealityCheckResponse,
} from "@/lib/contracts";

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<ApiResponse<T>> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const result = await response.json() as ApiResponse<T> | null;
    if (result?.ok === false && typeof result.error?.message === "string") return result;
    if (response.ok && result?.ok === true && result.data != null) return result;
    return { ok: false, error: { code: "unavailable", message: `The service returned an unexpected response (HTTP ${response.status}).` } };
  } catch {
    return { ok: false, error: { code: "unavailable", message: "Could not read a response from the service. Please try again." } };
  }
}

export function postIntent(body: IntentRequest, signal?: AbortSignal): Promise<IntentResponse> {
  return post("/api/intent", body, signal);
}

const discoveryMemo = new Map<string, { expires: number; response: DiscoverResponse }>();

function orderedEntries(values: DiscoverRequest["preferences"]) {
  return Object.entries(values).sort(([left], [right]) => left.localeCompare(right));
}

export async function postDiscover(body: DiscoverRequest, signal?: AbortSignal, bypassCache = false): Promise<DiscoverResponse> {
  const { intent, preferences, reactions = [] } = body;
  const key = JSON.stringify([
    { ...intent, preferences: orderedEntries(intent.preferences), constraints: orderedEntries(intent.constraints) },
    orderedEntries(preferences), reactions,
  ]);
  if (bypassCache) discoveryMemo.delete(key);
  const cached = discoveryMemo.get(key);
  if (!signal?.aborted && cached && cached.expires > Date.now()) return cached.response;
  discoveryMemo.delete(key);
  const response = await post<Extract<DiscoverResponse, { ok: true }>["data"]>("/api/discover", body, signal);
  if (!signal?.aborted && response.ok && response.data.content.length
    && response.data.content.every((item) => item.provenance.mode === "cache")
    && !response.data.liveAvailability && !response.data.stages?.some(({ status }) => status === "failed")) {
    if (discoveryMemo.size >= 8) {
      const oldest = discoveryMemo.keys().next();
      if (!oldest.done) discoveryMemo.delete(oldest.value);
    }
    discoveryMemo.set(key, { expires: Date.now() + 60_000, response });
  }
  return response;
}

export function postRealityCheck(body: RealityCheckRequest, signal?: AbortSignal): Promise<RealityCheckResponse> {
  return post("/api/reality-check", body, signal);
}
