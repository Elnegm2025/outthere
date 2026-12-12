import "server-only";
import type { DiscoveryTask, OrianeAdapter } from "../contracts";
import type { DiscoveryAccess } from "../cache/budget";
import { cachedSearch, cachedSources, seededSources } from "../cache/oriane";
import { LiveUnavailable, type SharedCache } from "../cache/shared-ledger.mjs";
import { matchTask, normalized, substantive, terms, type EvidenceTask } from "../discovery/relevance";
import type { Oriane } from "./client";
import { publicRow, toSocialContent, type OrianeRow, type Source } from "./content";

const videoFilters = {
  format: { includes: ["video" as const], operator: "and" as const },
  platform: { includes: ["youtube" as const, "tiktok" as const], operator: "and" as const },
};

type RetrievalScope = { required: string[]; avoidDining: boolean };
export type RetrievalReport = { completed: number; failed: number };

export function inScope(row: OrianeRow, scope?: RetrievalScope) {
  if (!scope) return true;
  const main = [row.title, row.caption, ...row.media.map(({ caption }) => caption)].filter(Boolean).join(" ");
  const primaryText = normalized(substantive(main));
  if (scope.avoidDining && /\b(?:restaurants?|(?:dinner|dining) (?:spots?|venues?))\b/.test(primaryText)) return false;
  const context = new Set(terms(substantive([...textFor(row), row.locationName].filter(Boolean).join(" "))));
  return scope.required.every((topic) => {
    const expected = terms(topic);
    return expected.length ? expected.every((word) => context.has(word)) : normalized(main).includes(normalized(topic));
  });
}

function textFor(row: OrianeRow) {
  return [row.title, row.caption, ...row.media.flatMap((media) => [media.caption, media.transcript, ...(media.onScreenText ?? [])])]
    .flatMap((text) => text ? [text.slice(0, 12_000)] : []);
}

function scores(task: EvidenceTask, row: OrianeRow, includeInstructional = true) {
  return Math.max(0, ...textFor(row).map((text) => matchTask(task, text, includeInstructional)?.score ?? 0));
}

function hasFull(row: OrianeRow) {
  return row.media.some((media) => "frames" in media);
}

export function distinct(sources: Source[]) {
  const unique = new Map<string, Source>();
  for (const source of sources) {
    const key = `${source.row.platform}:${source.row.platformId}`;
    const before = unique.get(key);
    if (!before || (!hasFull(before.row) && hasFull(source.row))) unique.set(key, source);
  }
  const ids = new Set<string>();
  return [...unique.values()].filter(({ row }) => {
    if (ids.has(row.id)) return false;
    ids.add(row.id);
    return true;
  });
}

export function availableSources() {
  return distinct([...seededSources(), ...cachedSources()]);
}

function options(task: DiscoveryTask, pool: Source[]) {
  return pool.flatMap((source) => {
    const score = scores(task, source.row);
    return score && toSocialContent(source) ? [{ source, score }] : [];
  }).sort((a, b) => b.score - a.score).slice(0, 8).map(({ source }) => source);
}

async function captionSearch(getClient: () => Promise<Oriane>, task: DiscoveryTask, cache?: SharedCache) {
  const values = [...new Set(task.queries.filter(({ strategy }) => strategy === "caption").map(({ text }) => text.trim().toLowerCase()))]
    .filter(Boolean).slice(0, 5).sort();
  if (!values.length) return [];
  return cachedSearch(`caption:${JSON.stringify(values)}`, async () => {
    const result = await (await getClient()).search({
      operator: "and",
      filters: { ...videoFilters, caption: { includesExactly: { values, operator: "or" }, operator: "and" } },
    }, 4);
    return { metadata: result.metadata, data: { results: result.data.results.map(publicRow) } };
  }, cache);
}

async function visualSearch(getClient: () => Promise<Oriane>, task: DiscoveryTask, visualContext: string, cache?: SharedCache) {
  const query = task.queries.find(({ strategy }) => strategy === "visual")?.text.trim();
  if (!query) return [];
  const text = visualContext ? `${query}; preferences: ${visualContext}`.slice(0, 300) : query;
  return cachedSearch(`visual:${text}`, async () => {
    const assetKey = `asset:${text}`;
    let result = await cache?.read<Awaited<ReturnType<Oriane["textAsset"]>>>(assetKey);
    if (!result) {
      result = await (await getClient()).textAsset(text);
      await cache?.write(assetKey, result);
    }
    const client = await getClient();
    const search = await client.search({
      operator: "and",
      filters: { ...videoFilters, visualSimilarity: { includes: { values: [{ assetId: result.data.id }], operator: "or" }, operator: "and" } },
    }, 4, "basic", "visualSimilarity:desc");
    return { metadata: search.metadata, data: { results: search.data.results.map(publicRow) } };
  }, cache);
}

function fulfilled<T>(results: PromiseSettledResult<T[]>[]) {
  return results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
}

export async function retrieveTasks(
  tasks: EvidenceTask[],
  client?: Oriane,
  { exclude = new Set<string>(), minimumCached = 2, visualContext = "", scope, report, access, isSupplemental }:
    { exclude?: Set<string>; minimumCached?: number; visualContext?: string; scope?: RetrievalScope; report?: RetrievalReport; access?: DiscoveryAccess; isSupplemental?: (task: EvidenceTask) => boolean } = {},
) {
  const pool = availableSources().filter(({ row }) => !exclude.has(row.id) && inScope(row, scope));
  const matches = tasks.map((task) => ({ task, sources: options(task, pool) }));
  const cached = distinct(matches.flatMap(({ sources }) => sources));
  if (!client && !access?.enabled) return cached;

  const missing = matches.filter(({ sources }) => sources.length < minimumCached).map(({ task }) => task);
  if (!missing.length) return cached;
  const cache = access?.cache;
  const requestKey = `retrieval:v1:${JSON.stringify({ tasks, exclude: [...exclude].sort(), minimumCached, visualContext, scope })}`;
  const eligible = (source: Source) => !exclude.has(source.row.id) && inScope(source.row, scope);
  try {
    const recorded = await cache?.read<Source[]>(requestKey);
    if (recorded) return distinct([...recorded.filter(eligible).map((source): Source => ({
      ...source, provenance: { ...source.provenance, mode: "cache" },
    })), ...cached]);
  } catch {
    return cached;
  }
  if (cached.length >= minimumCached && isSupplemental && missing.every(isSupplemental)) return cached;
  const getClient = client ? async () => client : access!.getClient;
  let failed = 0;
  const settle = async (searches: Promise<Source[]>[]) => {
    const results = await Promise.allSettled(searches);
    for (const result of results) {
      if (result.status === "fulfilled") {
        if (report) report.completed++;
      } else {
        failed++;
        if (report) report.failed++;
        access?.onLimit(result.reason instanceof LiveUnavailable ? result.reason.reason : "unavailable");
      }
    }
    return fulfilled(results);
  };
  const captions = await settle(missing.slice(0, 3).map((task) => captionSearch(getClient, task, cache)));
  captions.push(...await settle(missing.slice(3, 6).map((task) => captionSearch(getClient, task, cache))));
  const captionsAndCache = distinct([...captions.filter(eligible), ...cached]);
  const visualTasks = missing.filter((task) => task.queries.some(({ strategy }) => strategy === "visual")
    && options(task, captionsAndCache).length < minimumCached).slice(0, 2);
  const visual = await settle(visualTasks.map((task) => visualSearch(getClient, task, visualContext, cache)));
  const baseRows = distinct([...captions, ...visual]).filter((source) => !exclude.has(source.row.id) && toSocialContent(source));
  const cachedIds = new Set(cached.map(({ row }) => row.id));
  const visuals = new Set(visual.map(({ row }) => row.id));
  const shortlist = baseRows.filter(({ row }) => !cachedIds.has(row.id)).map((source) => ({
    id: source.row.id,
    score: Math.max(0, ...tasks.map((task) => scores(task, source.row, false))) + (visuals.has(source.row.id) ? 0.15 : 0),
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(({ id }) => id).sort();
  const full = shortlist.length ? await settle([cachedSearch(`full:${JSON.stringify(shortlist)}`, async () => {
    const result = await (await getClient()).search({ operator: "and", filters: { id: { includes: shortlist, operator: "and" } } }, shortlist.length, "full");
    return { metadata: result.metadata, data: { results: result.data.results.map(publicRow) } };
  }, cache)]).then((rows) => rows.filter(({ row }) => shortlist.includes(row.id))) : [];
  const combined = distinct([...full, ...baseRows, ...cached]).filter(({ row }) => inScope(row, scope));
  const selected = distinct(tasks.flatMap((task) => options(task, combined)));
  if (!failed && !access?.limit()) {
    try { await cache?.write(requestKey, selected); } catch { /* Best available results are still returned. */ }
  }
  return selected;
}

export const retrieveContent: OrianeAdapter = async (task) => (await retrieveTasks([task])).flatMap((source) => toSocialContent(source) ?? []);
