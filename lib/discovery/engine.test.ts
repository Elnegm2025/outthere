import { afterEach, expect, it, vi } from "vitest";
import { POST as discover } from "../../app/api/discover/route";
import { POST as realityCheck } from "../../app/api/reality-check/route";
import { cachedSearch, seededSources } from "../cache/oriane";
import seed from "../cache/seed.json";
import type { DiscoverResponse, DiscoveryTask, Intent, RealityCheckResponse } from "../contracts";
import { interpretIntentSync } from "../intent/interpreter";
import { Oriane } from "../oriane/client";
import { toSocialContent, type Snapshot } from "../oriane/content";
import { buildOutcome } from "../outcome/builder";
import { createProjectFromIntent } from "../projects/store";
import { applyReaction } from "../ranking/reactions";
import { analyze } from "./analyzer";
import { checkReality, runDiscovery } from "./engine";
import { discoveryScope, planDiscovery, visualSearchContext } from "./planner";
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

it.each(["", 5])("does not block a cache-backed Bali feed on supplemental warnings with duration %j", async (durationDays) => {
  const rawIntent = "I want five days in Bali for local food and nightlife";
  const { intent } = interpretIntentSync({ rawIntent, answers: { durationDays } });
  const preferences = { ...intent.preferences, ...intent.constraints, durationDays };
  const input = { intent, preferences };
  const getClient = vi.fn(async (): Promise<Oriane> => { throw new Error("Unexpected paid retrieval"); });
  const result = await runDiscovery(planDiscovery(input).tasks, undefined, visualSearchContext(input), discoveryScope(input), undefined, {
    enabled: true, getClient, limit: () => undefined, onLimit: vi.fn(), release: async () => {},
    cache: { read: async () => undefined, write: async () => {} },
  });
  expect(result.content).toHaveLength(16);
  expect(result.content.every(({ provenance }) => provenance.mode === "cache")).toBe(true);
  expect(getClient).not.toHaveBeenCalled();
});

it("returns the cached Bali Reality Check without acquiring a live client", async () => {
  const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali for local food and nightlife" });
  const getClient = vi.fn(async (): Promise<Oriane> => { throw new Error("Unexpected live client"); });
  const result = await checkReality({
    intent,
    contentId: "cnt_4578333bb890ce1ee54402482c12",
    preferences: { destination: "Bali", durationDays: 5, interests: ["nightlife", "food", "culture"], avoidedTags: ["bali", "food", "beach", "club"] },
  }, undefined, {
    enabled: true, getClient,
    limit: () => undefined, onLimit: vi.fn(), release: async () => {},
    cache: { read: async () => { throw new Error("Unexpected remote lookup"); }, write: async () => {} },
  });
  expect(result.status).toBe("compared");
  expect(result.content).toHaveLength(3);
  expect(result.content.every(({ provenance }) => provenance.mode === "cache")).toBe(true);
  expect(getClient).not.toHaveBeenCalled();
});

it("uses the edited destination when identifying a cached Reality Check source", async () => {
  vi.stubEnv("ORIANE_LIVE_ENABLED", undefined);
  const source = seededSources().find(({ row }) => row.profileHandle === "rnbsundaysbali")!;
  const { intent } = interpretIntentSync({ rawIntent: "Plan a trip to Kyoto focused on beach clubs and nightlife." });
  const response = await realityCheck(new Request("https://example.com/api/reality-check", {
    method: "POST",
    body: JSON.stringify({ intent, preferences: { destination: "Bali" }, contentId: source.row.id, entityId: "unknown" }),
  }));
  const result: RealityCheckResponse = await response.json();
  expect(result).toMatchObject({ ok: true, data: { summary: "The requested subject was not supported by the original post." } });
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
  const client = new Oriane(320);
  const search = vi.spyOn(client, "search").mockRejectedValue(new Error("No matching recording"));
  const asset = vi.spyOn(client, "textAsset").mockRejectedValue(new Error("No matching recording"));
  await runDiscovery(plan.tasks, client, visualSearchContext(input));
  expect(search).toHaveBeenCalledOnce();
  expect(asset).toHaveBeenCalledWith("Bali yoga; preferences: beach clubs");
});

it.each([
  ["I want to spend four days in Bali with friends, focused on beach clubs and nightlife, with a budget of AED 5,000.", "itinerary", true, "bali"],
  ["Help me redesign my living room with warm minimalism and natural materials without replacing my existing sofa.", "mood_board", true, "living room natural materials"],
  ["I want to discover unusual date-night experiences in Dubai that aren't restaurants.", "experience_collection", false, "dubai"],
  ["I want to learn how to make authentic Japanese ramen at home.", "learning_journey", false, "ramen"],
  ["I need inspiration for a contemporary men's wardrobe suitable for Dubai's climate.", "lookbook", false, "dubai"],
] as const)("uses genuine in-scope evidence or an honest empty collection for %s", async (rawIntent, format, hasEvidence, theme) => {
  vi.stubEnv("ORIANE_LIVE_ENABLED", undefined);
  const intent = { ...interpretIntentSync({ rawIntent: rawIntent.replace(/(?<=[a-z])-(?=[a-z])/gi, " ") }).intent, rawIntent };
  const response = await discover(new Request("https://example.com/api/discover", {
    method: "POST", body: JSON.stringify({ intent, preferences: {} }),
  }));
  const result: DiscoverResponse = await response.json();
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.message);
  expect(result.data.plan.tasks.some(({ queries }) => queries.some(({ text }) => text.toLowerCase().includes(theme)))).toBe(true);
  expect(result.data.content.length > 0).toBe(hasEvidence);
  expect(result.data.stages?.map(({ id, status }) => [id, status])).toEqual([
    ["understanding", "done"], ["discovering", "done"], ["perspectives", "skipped"], ["curating", "done"],
  ]);
  for (const stage of result.data.stages ?? []) {
    expect(Date.parse(stage.startedAt)).toBeLessThanOrEqual(Date.parse(stage.finishedAt));
  }
  expect(result.data.stages?.[1].detail).toContain(`${result.data.content.length} relevant cached posts`);
  const recordedIds = new Set(seededSources().map(({ row }) => row.id));
  const contentIds = new Set(result.data.content.map(({ id }) => id));
  expect(result.data.content.every(({ id, provenance }) => recordedIds.has(id) && provenance.mode === "cache")).toBe(true);
  if (theme === "living room natural materials") {
    expect(result.data.content.map(({ creator }) => creator.handle)).toEqual(["theinteriordesignshow"]);
  }
  expect(result.data.analyses.every(({ reason }) => /^The (caption|title|transcript|on-screen text) covers /.test(reason))).toBe(true);

  const outcome = buildOutcome({ ...createProjectFromIntent(intent), discovery: result.data }, result.data.ranking);
  expect(outcome.format).toBe(format);
  const items = outcome.sections.flatMap(({ items }) => items);
  expect(items.length > 0).toBe(hasEvidence);
  expect(items.every(({ supportingContentIds, tasks }) => supportingContentIds.length > 0
    && supportingContentIds.every((id) => contentIds.has(id))
    && tasks.every((task) => task.supportingContentIds.length > 0 && task.supportingContentIds.every((id) => contentIds.has(id))))).toBe(true);
  if (format === "experience_collection") expect(outcome.sections.some(({ id }) => id === "dining-drinks")).toBe(false);
});

it("keeps the room context on its own task and never returns the source as its own alternative", async () => {
  vi.stubEnv("ORIANE_LIVE_ENABLED", undefined);
  const { intent } = interpretIntentSync({ rawIntent: "Help me redesign my living room with warm minimalism and natural materials." });
  const submit = async (input: Pick<ReturnType<typeof createProjectFromIntent>, "intent" | "preferences" | "reactions">) => {
    const response = await discover(new Request("https://example.com/api/discover", {
      method: "POST", body: JSON.stringify(input),
    }));
    const result: DiscoverResponse = await response.json();
    if (!result.ok) throw new Error(result.error.message);
    return result.data;
  };
  const project = createProjectFromIntent(intent);
  const discovery = await submit(project);
  const source = discovery.content.find(({ creator }) => creator.handle === "theinteriordesignshow")!;
  const updated = applyReaction({ ...project, discovery }, {
    id: "alternative", type: "alternatives", contentId: source.id, createdAt: "2026-01-01T00:00:00Z",
  });
  const result = await submit(updated);
  const context = { strategy: "caption", text: "living room natural materials" };
  const roomTask = discovery.plan.tasks.find(({ queries }) => queries.some(({ text }) => text === context.text))!;
  expect(result.plan.tasks.find(({ id }) => id === roomTask.id)?.queries).toContainEqual(context);
  const alternative = result.plan.tasks.find(({ id }) => id.startsWith("followup-alt-"));
  expect(alternative).toBeDefined();
  expect(alternative?.queries).not.toContainEqual(context);
  expect(result.content.map(({ id }) => id)).not.toContain(source.id);
  expect(result.ranking.map(({ contentId }) => contentId)).not.toContain(source.id);

  const edited = interpretIntentSync({ rawIntent: intent.rawIntent, answers: { room: "living_room" } }).intent;
  const rediscovered = await submit({ ...updated, intent: edited, preferences: { room: "living_room" } });
  expect(rediscovered.plan.tasks.some(({ id }) => id.startsWith("followup-alt-"))).toBe(false);
  expect(rediscovered.content.map(({ id }) => id)).toContain(source.id);
  expect(rediscovered.ranking.map(({ contentId }) => contentId)).toContain(source.id);
});

it("excludes genuine dinner-venue posts when a Bali date night excludes restaurants", async () => {
  vi.stubEnv("ORIANE_LIVE_ENABLED", undefined);
  const find = async (rawIntent: string) => {
    const { intent } = interpretIntentSync({ rawIntent });
    expect(intent.domain).toBe("experience");
    const response = await discover(new Request("https://example.com/api/discover", {
      method: "POST", body: JSON.stringify({ intent, preferences: {} }),
    }));
    const result: DiscoverResponse = await response.json();
    if (!result.ok) throw new Error(result.error.message);
    return result.data.content.map(({ creator }) => creator.handle);
  };
  expect(await find("I want to discover unusual date night experiences in Bali.")).toContain("missfishbali");
  expect(await find("I want to discover unusual date night experiences in Bali that are not restaurants.")).not.toContain("missfishbali");
});

it("exposes the shared lifetime cap with an empty response and makes no Oriane calls", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("ORIANE_LIVE_ENABLED", "true");
  vi.stubEnv("ORIANE_API_KEY", "local-test-only");
  vi.stubEnv("ORIANE_CREDIT_CEILING", "3000");
  vi.stubEnv("KV_REST_API_URL", "https://test.upstash.io");
  vi.stubEnv("KV_REST_API_TOKEN", "test-ledger-token");
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    expect(new URL(String(url)).hostname).toBe("test.upstash.io");
    const [command] = JSON.parse(String(init?.body)) as string[];
    return Response.json({ result: command === "EVAL" ? "credit_ceiling" : null });
  });
  const { intent } = interpretIntentSync({ rawIntent: "Plan four days in Lisbon focused on local food." });
  const response = await discover(new Request("https://example.com/api/discover", {
    method: "POST", headers: { "x-vercel-forwarded-for": "192.0.2.3" },
    body: JSON.stringify({ intent, preferences: {} }),
  }));
  const result: DiscoverResponse = await response.json();
  expect(result).toMatchObject({
    ok: true, data: { content: [], ranking: [], liveAvailability: { reason: "credit_ceiling", message: expect.stringContaining("No relevant cached posts") } },
  });
  expect(fetch.mock.calls.filter(([, init]) => String(init?.body).includes('"EVAL"'))).toHaveLength(1);
});
