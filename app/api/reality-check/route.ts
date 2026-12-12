import type { RealityCheckResponse } from "../../../lib/contracts";
import { discoveryAccess, discoveryAvailability } from "../../../lib/cache/budget";
import { checkReality } from "../../../lib/discovery/engine";
import { boundedJson, realityRequest } from "../../../lib/discovery/request";

export const maxDuration = 90;

export async function POST(request: Request): Promise<Response> {
  const input = await boundedJson(request);
  if (!realityRequest(input)) {
    return Response.json({ ok: false, error: { code: "invalid_request", message: "Provide a valid intent and a source to compare." } } satisfies RealityCheckResponse, { status: 400 });
  }
  const live = discoveryAccess(request);
  try {
    const data = await checkReality(input, undefined, live);
    const liveAvailability = discoveryAvailability(live, data.content.length);
    return Response.json({ ok: true, data: { ...data, liveAvailability } } satisfies RealityCheckResponse);
  } catch {
    return Response.json({ ok: false, error: { code: "unavailable", message: "Reality Check could not complete. Try again shortly." } } satisfies RealityCheckResponse, { status: 503 });
  } finally {
    await live.release();
  }
}
