import type { DiscoverResponse, DiscoveryStage } from "../../../lib/contracts";
import { discoveryAccess, discoveryAvailability } from "../../../lib/cache/budget";
import { runDiscovery } from "../../../lib/discovery/engine";
import { discoveryScope, planDiscovery, visualSearchContext } from "../../../lib/discovery/planner";
import { boundedJson, discoverRequest } from "../../../lib/discovery/request";
import { rankContent } from "../../../lib/ranking/ranker";
import { alternativeTaskId } from "../../../lib/ranking/reactions";

export const maxDuration = 90;

export async function POST(request: Request): Promise<Response> {
  const input = await boundedJson(request);
  if (!discoverRequest(input)) {
    return Response.json({ ok: false, error: { code: "invalid_request", message: "Provide a valid intent and discovery preferences." } } satisfies DiscoverResponse, { status: 400 });
  }
  const live = discoveryAccess(request);
  try {
    const now = () => new Date().toISOString();
    const understanding = now();
    const plan = planDiscovery(input);
    const scope = discoveryScope(input);
    const followUp = input.reactions?.findLast(({ type }) => type === "alternatives" || type === "more_like_this" || type === "refine");
    const source = followUp?.type === "alternatives" ? followUp.contentId : undefined;
    const exclude = source && plan.tasks.some(({ id }) => id === alternativeTaskId(source)) ? new Set([source]) : undefined;
    const discovering = now();
    const report = { completed: 0, failed: 0 };
    const discovery = await runDiscovery(plan.tasks, undefined, visualSearchContext(input), scope, report, live, exclude);
    const curating = now();
    const ranking = rankContent(input, discovery);
    const cached = discovery.content.filter(({ provenance }) => provenance.mode === "cache").length;
    const livePosts = discovery.content.length - cached;
    const liveAvailability = discoveryAvailability(live, discovery.content.length);
    const detail = [
      ...(report.completed ? [`${report.completed} Oriane retrieval steps completed`] : ["Genuine Oriane cache checked"]),
      ...(report.failed ? [`${report.failed} retrieval steps could not complete`] : []),
      `${cached} relevant cached posts`,
      ...(livePosts ? [`${livePosts} relevant live posts`] : []),
      ...(liveAvailability ? [liveAvailability.message] : []),
    ].join(" · ");
    const stages: DiscoveryStage[] = [
      { id: "understanding", status: "done", detail: `Planned ${plan.tasks.length} discovery categories for your interpreted goal.`, startedAt: understanding, finishedAt: discovering },
      { id: "discovering", status: liveAvailability && !discovery.content.length ? "failed" : "done", detail, startedAt: discovering, finishedAt: curating },
      { id: "perspectives", status: "skipped", detail: "A source-specific comparison runs only when you request a Reality Check.", startedAt: curating, finishedAt: curating },
      { id: "curating", status: "done", detail: ranking.length ? `Ranked ${ranking.length} relevant posts for your goal and preferences.` : "No relevant posts to rank.", startedAt: curating, finishedAt: now() },
    ];
    return Response.json({ ok: true, data: { ...discovery, plan, ranking, stages, liveAvailability } } satisfies DiscoverResponse);
  } catch {
    return Response.json({ ok: false, error: { code: "unavailable", message: "Discovery could not complete. Try again shortly." } } satisfies DiscoverResponse, { status: 503 });
  } finally {
    await live.release();
  }
}
