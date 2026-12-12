import type { RealityCheckResponse } from "../../../lib/contracts";
import { authorizedLive } from "../../../lib/cache/budget";
import { checkReality } from "../../../lib/discovery/engine";
import { boundedJson, realityRequest } from "../../../lib/discovery/request";

export async function POST(request: Request): Promise<Response> {
  const input = await boundedJson(request);
  if (!realityRequest(input)) {
    return Response.json({ ok: false, error: { code: "invalid_request", message: "Provide a valid intent and a source to compare." } } satisfies RealityCheckResponse, { status: 400 });
  }
  const live = authorizedLive(request);
  try {
    const data = await checkReality(input, live?.client);
    return Response.json({ ok: true, data } satisfies RealityCheckResponse);
  } catch {
    return Response.json({ ok: false, error: { code: "unavailable", message: "Reality Check could not complete. Try again shortly." } } satisfies RealityCheckResponse, { status: 503 });
  } finally {
    live?.release();
  }
}
