import "server-only";
import type { DiscoveryResult, DiscoveryTask, Evidence, RealityCheckRequest, RealityCheckResult } from "../contracts";
import type { DiscoveryAccess } from "../cache/budget";
import { sharedSource } from "../cache/oriane";
import { availableSources, inScope, retrieveTasks, type RetrievalReport } from "../oriane/adapter";
import type { Oriane } from "../oriane/client";
import { toSocialContent, type Source } from "../oriane/content";
import { analyzeWithSourceText, clusterContent } from "./analyzer";
import { discoveryScope, planDiscovery } from "./planner";
import { matchTask, normalized, substantive, terms } from "./relevance";

function evaluateSources(tasks: DiscoveryTask[], sources: Source[], limit = 24) {
  return sources.flatMap((source) => {
    const content = toSocialContent(source);
    if (!content) return [];
    const evaluated = analyzeWithSourceText(tasks, content, source.row);
    return evaluated.analysis.relevance > 0 ? [{ content, ...evaluated }] : [];
  }).sort((a, b) => b.analysis.relevance - a.analysis.relevance).slice(0, limit);
}

export function assemble(tasks: DiscoveryTask[], sources: Source[], limit = 24): DiscoveryResult {
  const evaluated = evaluateSources(tasks, sources, limit);
  const analyses = evaluated.map(({ analysis }) => analysis);
  return { content: evaluated.map(({ content }) => content), analyses, clusters: clusterContent(analyses) };
}

export async function runDiscovery(
  tasks: DiscoveryTask[], client?: Oriane, visualContext?: string,
  scope?: ReturnType<typeof discoveryScope>, report?: RetrievalReport, access?: DiscoveryAccess, exclude?: Set<string>,
) {
  return assemble(tasks, await retrieveTasks(tasks, client, {
    visualContext, scope, report, access, exclude,
    isSupplemental: ({ id }) => id.startsWith("travel-reality-"),
  }));
}

export async function checkReality(request: RealityCheckRequest, client?: Oriane, access?: DiscoveryAccess): Promise<RealityCheckResult> {
  const none = (summary: string): RealityCheckResult => ({
    status: "unavailable", summary, content: [], analyses: [], clusters: [],
    claims: [{ id: "perspectives:unavailable", text: summary, evidence: [{ id: "perspectives:unavailable:evidence", text: summary, kind: "unavailable", contentId: request.contentId }] }],
  });
  const context = { intent: request.intent, preferences: request.preferences ?? {} };
  const plan = planDiscovery(context);
  const scope = discoveryScope(context);
  const seed = availableSources().find(({ row }) => row.id === request.contentId)
    ?? await sharedSource(access?.cache, request.contentId).catch(() => undefined);
  if (!seed || !inScope(seed.row, scope)) return none("The original post is not in the matching evidence cache, so a comparison cannot be grounded.");
  const [selected] = evaluateSources(plan.tasks, [seed]);
  if (!selected) return none("There is not enough source context to identify what another creator would need to compare.");
  const { content: source, analysis } = selected;
  const entity = request.entityId ? analysis.entities.find(({ id }) => id === request.entityId) : analysis.entities[0];
  if (!entity) return none("The requested subject was not supported by the original post.");

  const place = entity.kind === "place";
  const task = place
    ? { id: entity.id, label: entity.name, objective: entity.name, queries: [{ strategy: "caption" as const, text: entity.name }, { strategy: "visual" as const, text: entity.name }] }
    : plan.tasks.find(({ id }) => id === entity.id);
  if (!task) return none("No evidence query is available for the requested subject.");
  const subject = new Set(terms(entity.name));
  const matchingDetails = (item: Evidence, sourceTextByEvidenceId: Map<string, string>) => {
    const passage = sourceTextByEvidenceId.get(item.id);
    if (!passage) return [];
    const text = substantive(passage);
    if (place && !` ${normalized(text)} `.includes(` ${normalized(entity.name)} `)) return [];
    const match = matchTask(task, text);
    if (!match) return [];
    return terms(text).filter((word) => !subject.has(word) && !match.matches.includes(word));
  };
  const previous = new Set(analysis.claims.flatMap(({ evidence }) =>
    evidence.flatMap((item) => matchingDetails(item, selected.sourceTextByEvidenceId))));
  const creator = (handle: string) => normalized(handle).replace(/ /g, "");
  const compare = (candidates: Source[]): RealityCheckResult | undefined => {
    const creators = new Set([creator(source.creator.handle)]);
    const posts = evaluateSources([task], candidates);
    const analyses = posts.flatMap(({ analysis: entry, content, sourceTextByEvidenceId }) => {
      const author = creator(content.creator.handle);
      if (creators.has(author)) return [];
      const claims = entry.claims.filter(({ evidence }) => evidence.some((item) =>
        matchingDetails(item, sourceTextByEvidenceId).filter((word) => !previous.has(word)).length >= 4));
      if (!claims.length) return [];
      creators.add(author);
      return [{ ...entry, claims }];
    }).slice(0, 3);
    if (!analyses.length) return;
    const content = posts.map(({ content }) => content).filter((post) => analyses.some(({ contentId }) => post.id === contentId));
    return {
      status: "compared",
      summary: `These creators contribute different details about “${entity.name}”. The available evidence does not establish opposing views or independently verify their claims.`,
      content, analyses, clusters: clusterContent(analyses),
      claims: analyses.flatMap(({ claims }) => claims),
    };
  };
  const retrieval = { exclude: new Set([request.contentId]), minimumCached: 8, scope };
  const cached = compare(await retrieveTasks([task], undefined, retrieval));
  if (cached) return cached;
  if (client || access?.enabled) {
    const expanded = compare(await retrieveTasks([task], client, { ...retrieval, access }));
    if (expanded) return expanded;
  }
  return none(`No independently attributable post with meaningfully different evidence was found for “${entity.name}”.`);
}
