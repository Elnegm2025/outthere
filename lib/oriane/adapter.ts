import "server-only";
import type { DiscoveryTask, OrianeAdapter } from "../contracts";
import { cachedSearch, cachedSources, seededSources } from "../cache/oriane";
import { matchTask } from "../discovery/relevance";
import type { Oriane } from "./client";
import { publicRow, toSocialContent, type OrianeRow, type Source } from "./content";

const videoFilters = {
  format: { includes: ["video" as const], operator: "and" as const },
  platform: { includes: ["youtube" as const, "tiktok" as const], operator: "and" as const },
};

function textFor(row: OrianeRow) {
  return [row.title, row.caption, ...row.media.flatMap((media) => [media.caption, media.transcript, ...(media.onScreenText ?? [])])]
    .flatMap((text) => text ? [text.slice(0, 12_000)] : []);
}

function scores(task: DiscoveryTask, row: OrianeRow) {
  return Math.max(0, ...textFor(row).map((text) => matchTask(task, text)?.score ?? 0));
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

async function captionSearch(client: Oriane, task: DiscoveryTask) {
  const values = [...new Set(task.queries.filter(({ strategy }) => strategy === "caption").map(({ text }) => text.trim().toLowerCase()))]
    .filter(Boolean).slice(0, 5).sort();
  if (!values.length) return [];
  return cachedSearch(`caption:${JSON.stringify(values)}`, async () => {
    const result = await client.search({
      operator: "and",
      filters: { ...videoFilters, caption: { includesExactly: { values, operator: "or" }, operator: "and" } },
    }, 6);
    return { metadata: result.metadata, data: { results: result.data.results.map(publicRow) } };
  });
}

async function visualSearch(client: Oriane, task: DiscoveryTask, visualContext: string) {
  const query = task.queries.find(({ strategy }) => strategy === "visual")?.text.trim();
  if (!query) return [];
  const text = visualContext ? `${query}; preferences: ${visualContext}`.slice(0, 300) : query;
  return cachedSearch(`visual:${text}`, async () => {
    const result = await client.textAsset(text);
    const search = await client.search({
      operator: "and",
      filters: { ...videoFilters, visualSimilarity: { includes: { values: [{ assetId: result.data.id }], operator: "or" }, operator: "and" } },
    }, 4, "basic", "visualSimilarity:desc");
    return { metadata: search.metadata, data: { results: search.data.results.map(publicRow) } };
  });
}

function fulfilled<T>(results: PromiseSettledResult<T[]>[]) {
  return results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
}

export async function retrieveTasks(
  tasks: DiscoveryTask[],
  client?: Oriane,
  { exclude = new Set<string>(), minimumCached = 2, visualContext = "" } = {},
) {
  const pool = availableSources().filter(({ row }) => !exclude.has(row.id));
  const cached = distinct(tasks.flatMap((task) => options(task, pool)));
  if (!client) return cached;

  const missing = tasks.filter((task) => options(task, pool).length < minimumCached);
  if (!missing.length) return cached;
  const captions = fulfilled(await Promise.allSettled(missing.slice(0, 3).map((task) => captionSearch(client, task))));
  captions.push(...fulfilled(await Promise.allSettled(missing.slice(3, 6).map((task) => captionSearch(client, task)))));
  const visualTasks = missing.filter((task) => task.queries.some(({ strategy }) => strategy === "visual")).slice(0, 3);
  const visual = fulfilled(await Promise.allSettled(visualTasks.map((task) => visualSearch(client, task, visualContext))));
  const baseRows = distinct([...captions, ...visual]).filter((source) => !exclude.has(source.row.id) && toSocialContent(source));
  const visuals = new Set(visual.map(({ row }) => row.id));
  const shortlist = baseRows.map((source) => ({
    id: source.row.id,
    score: Math.max(0, ...tasks.map((task) => scores(task, source.row))) + (visuals.has(source.row.id) ? 0.15 : 0),
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 4).map(({ id }) => id).sort();
  const full = shortlist.length ? fulfilled(await Promise.allSettled([cachedSearch(`full:${JSON.stringify(shortlist)}`, async () => {
    const result = await client.search({ operator: "and", filters: { id: { includes: shortlist, operator: "and" } } }, shortlist.length, "full");
    return { metadata: result.metadata, data: { results: result.data.results.filter((row) => shortlist.includes(row.id)).map(publicRow) } };
  })])) : [];
  const combined = distinct([...full, ...baseRows, ...cached]);
  return distinct(tasks.flatMap((task) => options(task, combined)));
}

export const retrieveContent: OrianeAdapter = async (task) => (await retrieveTasks([task])).flatMap((source) => toSocialContent(source) ?? []);
