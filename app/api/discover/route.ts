import type { DiscoverResponse } from "../../../lib/contracts";
import { authorizedLive } from "../../../lib/cache/budget";
import { runDiscovery } from "../../../lib/discovery/engine";
import { planDiscovery, visualSearchContext } from "../../../lib/discovery/planner";
import { boundedJson, discoverRequest } from "../../../lib/discovery/request";
import { rankContent } from "../../../lib/ranking/ranker";

export async function POST(request: Request): Promise<Response> {
  const input = await boundedJson(request);
  if (!discoverRequest(input)) {
    return Response.json({ ok: false, error: { code: "invalid_request", message: "Provide a valid intent and discovery preferences." } } satisfies DiscoverResponse, { status: 400 });
  }
  const live = authorizedLive(request);
  try {
    const plan = planDiscovery(input);
    const discovery = await runDiscovery(plan.tasks, live?.client, visualSearchContext(input));
    const ranking = rankContent(input, discovery);
    return Response.json({ ok: true, data: { ...discovery, plan, ranking } } satisfies DiscoverResponse);
  } catch {
    return Response.json({ ok: false, error: { code: "unavailable", message: "Discovery could not complete. Try again shortly." } } satisfies DiscoverResponse, { status: 503 });
  } finally {
    live?.release();
  }
}
