import { afterEach, expect, it, vi } from "vitest";
import { cachedSearch, seededSources } from "../cache/oriane";
import seed from "../cache/seed.json";
import type { DiscoveryTask, Intent } from "../contracts";
import { Oriane } from "../oriane/client";
import { toSocialContent, type Snapshot } from "../oriane/content";
import { analyze } from "./analyzer";
import { checkReality, runDiscovery } from "./engine";
import { planDiscovery, visualSearchContext } from "./planner";
import { matchTask } from "./relevance";

vi.mock("server-only", () => ({}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function task(text: string, label = text): DiscoveryTask {
  return { id: text, label, objective: text, queries: [{ strategy: "caption", text }] };
}

function intent(tasks: DiscoveryTask[]): Intent {
  return {
    rawIntent: tasks.map(({ label }) => label).join(", "), goal: tasks.map(({ objective }) => objective).join(", "), domain: "test",
    outcomeType: "action_plan", constraints: {}, preferences: {}, confidence: 1, clarifications: [], discoveryTasks: tasks,
  };
}

it.each([
  [task("Bali nightlife"), task("Bali food")],
  [task("Japandi makeover"), task("Japandi interior")],
  [task("Date night ideas"), task("Date night outfit")],
])("uses only recorded, attributable Oriane video evidence for a cache-only journey", async (...tasks) => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const result = await runDiscovery(planDiscovery({ intent: intent(tasks), preferences: {} }).tasks);
  expect(fetch).not.toHaveBeenCalled();
  expect(result.content.length).toBeGreaterThanOrEqual(3);
  expect(new Set(result.content.map(({ id }) => id)).size).toBe(result.content.length);
  expect(result.clusters.map(({ label }) => label)).toEqual(expect.arrayContaining(tasks.map(({ label }) => label)));
  expect(result.content.every((post) => post.provenance.mode === "cache" && /^req_/.test(post.provenance.requestId)
    && post.creator.handle && Number.isSafeInteger(post.viewsCount) && !Number.isNaN(Date.parse(post.publishedAt))
    && ["www.tiktok.com", "www.youtube-nocookie.com"].includes(new URL(post.embedUrl!).hostname))).toBe(true);
});

it("attributes genuine source excerpts and times instead of treating their claims as verified", () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "theinteriordesignshow")!;
  const content = toSocialContent(source)!;
  const result = analyze([task("Japandi design")], content, source.row);
  expect(result.relevance).toBeGreaterThan(0);
  expect(result.claims.flatMap(({ evidence }) => evidence)).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "creator_statement", source: "caption", contentId: content.id }),
    expect.objectContaining({ kind: "observed", source: "frame", contentId: content.id, timestampSeconds: content.frames[0].timestampSeconds }),
  ]));
  expect(result.claims.flatMap(({ evidence }) => evidence).some(({ kind }) => kind === "verified_fact")).toBe(false);
});

it("does not admit incidental hashtag matches or use views as proof of relevance", () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "sammybanh")!;
  expect(matchTask(task("Bali nightlife"), source.row.caption!)).toBeNull();
  expect(matchTask(task("Japandi bedroom"), "A day at the market. #japandi #bedroom")).toBeNull();
});

it("requires the outfit topic, not just the date-night setting", () => {
  const dinner = seededSources().find(({ row }) => row.profileHandle === "faithamin1")!;
  const fashion = seededSources().find(({ row }) => row.profileHandle === "lemondegourmand")!;
  const outfit = task("Date night outfit");
  expect(matchTask(outfit, dinner.row.caption!)).toBeNull();
  expect(matchTask(outfit, fashion.row.caption!)).toMatchObject({ matches: ["date", "night", "outfit"] });
});

it("finds genuine bedroom refresh and upgrade videos for a Japandi bedroom makeover", async () => {
  const makeover = task("Japandi bedroom makeover");
  const discovery = await runDiscovery(planDiscovery({ intent: intent([makeover]), preferences: {} }).tasks);
  expect(discovery.content.map(({ creator }) => creator.handle)).toEqual(expect.arrayContaining(["jeffyamazaki", "emilymargaret__"]));
  expect(discovery.content.some(({ creator }) => creator.handle === "dantonehome_world")).toBe(false);
});

it("compares distinct source contributions and explicitly reports unavailable comparisons", async () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "theinteriordesignshow")!;
  const subject = task("Japandi", "Japandi").id;
  const selected = { intent: intent([task("Japandi", "Japandi")]), contentId: source.row.id };
  const compared = await checkReality({ ...selected, entityId: subject });
  expect(compared.status).toBe("compared");
  expect(compared.summary).toContain("does not establish opposing views");
  expect(compared.content.every((post) => post.creator.handle !== source.row.profileHandle && post.provenance.mode === "cache")).toBe(true);
  expect(compared.claims.every(({ evidence }) => evidence.every(({ kind }) => kind !== "verified_fact"))).toBe(true);
  const unavailable = await checkReality({ ...selected, entityId: "unsupported-subject" });
  expect(unavailable.status).toBe("unavailable");
  expect(unavailable.content).toEqual([]);
  expect(unavailable.claims[0].evidence[0].kind).toBe("unavailable");
});

it("deduplicates in-flight cache misses, then replays the original request ID and timestamp", async () => {
  const snapshot = seed[0] as Snapshot;
  const load = vi.fn(async () => snapshot);
  const [first, second] = await Promise.all([cachedSearch("test:provenance", load), cachedSearch("test:provenance", load)]);
  const hit = await cachedSearch("test:provenance", load);
  expect(load).toHaveBeenCalledTimes(1);
  expect(first[0].provenance).toMatchObject({ mode: "live", requestId: snapshot.metadata.requestId });
  expect(second).toEqual(first);
  expect(hit[0].provenance).toEqual({ ...first[0].provenance, mode: "cache" });
});

it("does not use a song transcript as a different perspective on Bali nightlife", async () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "rnbsundaysbali")!;
  const music = seededSources().find(({ row }) => row.profileHandle === "torilevett")!;
  const nightlife = task("Bali nightlife");
  expect(matchTask(nightlife, music.row.caption!)).not.toBeNull();
  expect(music.row.media[0].transcriptChunks?.[0].text).toBe("I can't come out of my mind");

  const comparison = await checkReality({ intent: intent([nightlife]), contentId: source.row.id, entityId: nightlife.id });
  expect(comparison.content.some(({ id }) => id === music.row.id)).toBe(false);
  expect(comparison.claims.every(({ evidence }) => evidence.some((item) => item.kind === "unavailable" || matchTask(nightlife, item.text)))).toBe(true);
});

it("uses full source captions for comparisons while keeping the displayed evidence excerpt clipped", async () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "faithamin1")!;
  const restaurant = seededSources().find(({ row }) => row.profileHandle === "missfishbali")!;
  const dinner = task("Date night dinner");
  const comparison = await checkReality({ intent: intent([dinner]), contentId: source.row.id, entityId: dinner.id });
  expect(comparison.status).toBe("compared");
  expect(comparison.content.map(({ id }) => id)).toContain(restaurant.row.id);
  const evidence = comparison.claims.flatMap((claim) => claim.evidence).find((item) => item.contentId === restaurant.row.id)!;
  expect(evidence.text.endsWith("…")).toBe(true);
  expect(matchTask(dinner, evidence.text)).toBeNull();
  expect(matchTask(dinner, restaurant.row.caption!)).not.toBeNull();
});

it("passes preferences to semantic retrieval without treating them as cache relevance evidence", async () => {
  const beachClub = seededSources().find(({ row }) => row.profileHandle === "scottlimmm")!;
  const input = { intent: intent([task("Bali yoga")]), preferences: { setting: "beach clubs" } };
  const plan = planDiscovery(input);
  expect(plan.tasks[0].queries).toContainEqual({ strategy: "visual", text: "Bali yoga" });
  expect(matchTask(task("Bali beach clubs"), beachClub.row.caption!)).not.toBeNull();
  expect((await runDiscovery(plan.tasks)).content).toEqual([]);

  vi.stubEnv("ORIANE_API_KEY", "local-test-only");
  const client = new Oriane(320, () => {});
  const search = vi.spyOn(client, "search").mockRejectedValue(new Error("No matching recording"));
  const asset = vi.spyOn(client, "textAsset").mockRejectedValue(new Error("No matching recording"));
  await runDiscovery(plan.tasks, client, visualSearchContext(input));
  expect(search).toHaveBeenCalledOnce();
  expect(asset).toHaveBeenCalledWith("Bali yoga; preferences: beach clubs");
});
