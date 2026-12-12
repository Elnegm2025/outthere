import "server-only";
import type { DiscoveryResult, DiscoveryTask, RealityCheckRequest, RealityCheckResult } from "../contracts";
import { availableSources, retrieveTasks } from "../oriane/adapter";
import type { Oriane } from "../oriane/client";
import { toSocialContent, type Source } from "../oriane/content";
import { analyze, clusterContent } from "./analyzer";
import { planDiscovery } from "./planner";
import { normalized, terms } from "./relevance";

export function assemble(tasks: DiscoveryTask[], sources: Source[], limit = 24): DiscoveryResult {
  const evaluated = sources.flatMap((source) => {
    const content = toSocialContent(source);
    if (!content) return [];
    const analysis = analyze(tasks, content, source.row);
    return analysis.relevance > 0 ? [{ content, analysis }] : [];
  }).sort((a, b) => b.analysis.relevance - a.analysis.relevance).slice(0, limit);
  const analyses = evaluated.map(({ analysis }) => analysis);
  return { content: evaluated.map(({ content }) => content), analyses, clusters: clusterContent(analyses) };
}

export async function runDiscovery(tasks: DiscoveryTask[], client?: Oriane) {
  return assemble(tasks, await retrieveTasks(tasks, client));
}

export async function checkReality(request: RealityCheckRequest, client?: Oriane): Promise<RealityCheckResult> {
  const none = (summary: string): RealityCheckResult => ({
    status: "unavailable", summary, content: [], analyses: [], clusters: [],
    claims: [{ id: "perspectives:unavailable", text: summary, evidence: [{ id: "perspectives:unavailable:evidence", text: summary, kind: "unavailable", contentId: request.contentId }] }],
  });
  const plan = planDiscovery({ intent: request.intent, preferences: {} });
  const seed = availableSources().find(({ row }) => row.id === request.contentId);
  if (!seed) return none("The original post is not in the evidence cache, so a comparison cannot be grounded.");
  const selected = assemble(plan.tasks, [seed]);
  const source = selected.content[0];
  const analysis = selected.analyses[0];
  if (!source || !analysis) return none("There is not enough source context to identify what another creator would need to compare.");
  const entity = request.entityId ? analysis.entities.find(({ id }) => id === request.entityId) : analysis.entities[0];
  if (!entity) return none("The requested subject was not supported by the original post.");

  const place = entity.kind === "place";
  const task = place
    ? { id: entity.id, label: entity.name, objective: entity.name, queries: [{ strategy: "caption" as const, text: entity.name }, { strategy: "visual" as const, text: entity.name }] }
    : plan.tasks.find(({ id }) => id === entity.id);
  if (!task) return none("No evidence query is available for the requested subject.");
  const candidates = await retrieveTasks([task], client, new Set([request.contentId]), 8);
  const subject = new Set(terms(entity.name));
  const previous = new Set(analysis.claims.flatMap(({ evidence }) => evidence.flatMap((item) => item.kind === "creator_statement" || item.kind === "observed" && item.source === "ocr" ? terms(item.text) : [])));
  const creator = (handle: string) => normalized(handle).replace(/ /g, "");
  const creators = new Set([creator(source.creator.handle)]);
  const posts = assemble([task], candidates);
  const analyses = posts.analyses.filter((entry, i) => {
    const content = posts.content[i];
    const author = creator(content.creator.handle);
    if (creators.has(author)) return false;
    const different = entry.claims.some(({ evidence }) => evidence.some((item) => {
      if (item.kind !== "creator_statement" && !(item.kind === "observed" && item.source === "ocr")) return false;
      if (place && !entity.name.split(/\s+/).every((word) => normalized(item.text).includes(normalized(word)))) return false;
      const unique = terms(item.text).filter((word) => !subject.has(word) && !previous.has(word));
      return unique.length >= 4;
    }));
    if (different) creators.add(author);
    return different;
  }).slice(0, 3);
  if (!analyses.length) return none(`No independently attributable post with meaningfully different evidence was found for “${entity.name}”.`);
  const content = posts.content.filter((post) => analyses.some(({ contentId }) => post.id === contentId));
  return {
    status: "compared",
    summary: `These creators contribute different details about “${entity.name}”. The available evidence does not establish opposing views or independently verify their claims.`,
    content, analyses, clusters: clusterContent(analyses),
    claims: analyses.flatMap(({ claims }) => claims.filter(({ evidence }) => evidence.some((item) => item.kind === "creator_statement" || item.kind === "observed" && item.source === "ocr"))),
  };
}
