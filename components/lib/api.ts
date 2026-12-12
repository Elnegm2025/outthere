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

export function postDiscover(body: DiscoverRequest, signal?: AbortSignal): Promise<DiscoverResponse> {
  return post("/api/discover", body, signal);
}

export function postRealityCheck(body: RealityCheckRequest, signal?: AbortSignal): Promise<RealityCheckResponse> {
  return post("/api/reality-check", body, signal);
}
