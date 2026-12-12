import { expect, it, vi } from "vitest";
import { interpretIntentSync } from "../intent/interpreter";
import type { Snapshot } from "../oriane/content";
import { runDiscovery } from "./engine";
import { discoveryScope, planDiscovery } from "./planner";
import { matchTask } from "./relevance";

vi.mock("server-only", () => ({}));

it("replays recorded recipe captions without admitting incidental topic mentions or fetching again", async () => {
  const input = { intent: interpretIntentSync({ rawIntent: "I want to learn how to make authentic Japanese ramen at home." }).intent, preferences: {} };
  const { tasks } = planDiscovery(input);
  const snapshot = {
    metadata: { requestId: "req_ADT7dyYFEqYH7mosIBB5Mp6pyXu3", executionTime: 16494, timestamp: 1797075867426, creditsConsumed: 8 },
    data: { results: [
      {
        id: "cnt_d763b5b9513464378974c4ac99d5", platform: "tiktok", platformId: "7714386795546316071", format: "video",
        profileHandle: "rikueats", profileDisplayName: "Riku Eats", title: null, thumbnailMediaUrl: null,
        publishedAt: "2026-12-01T17:20:48.000Z", viewsCount: 36600, media: [],
        caption: "Essen aus Anime: Narutos Miso Tonkotsu Ramen!🍜 … "
          + "Etwa 15 Minuten sanft köcheln lassen, bis fast keine Flüssigkeit mehr übrig ist. 2. Für die Tare Misopaste, Sojasauce, Zucker und Knoblauch direkt in einer Ramenschüssel verrühren. 3. Wasser mit Hühnerbrühepulver erhitzen, Milch dazugeben und nur noch sanft heiß werden lassen.",
      },
      {
        id: "cnt_fa33849cb3cec1a6e3feb2d6952d", platform: "tiktok", platformId: "7711948522303671582", format: "video",
        profileHandle: "flakeysalt", profileDisplayName: "Joshua weissman", title: null, thumbnailMediaUrl: null,
        publishedAt: "2026-11-25T03:39:16.000Z", viewsCount: 59800, media: [],
        caption: "ramen research is important and so is getting your #GalaxyTabS12Ultra this Black Friday. Link in Bio. @samsungus  #SamsungPartner #ExploreGalaxy #GalaxyAI",
      },
    ] },
  } satisfies Snapshot;
  const empty = { ...snapshot, data: { results: [] } };
  const getClient = vi.fn().mockRejectedValue(new Error("Paid call attempted during cache replay"));
  const result = await runDiscovery(tasks, undefined, "", discoveryScope(input), undefined, {
    enabled: true, getClient, release: vi.fn(), limit: () => undefined, onLimit: vi.fn(),
    cache: {
      read: async <T,>(key: string) => (key === `visual:${tasks[1].queries.find(({ strategy }) => strategy === "visual")!.text}`
        ? snapshot : key.startsWith("caption:") || key.startsWith("visual:") || key.startsWith("full:") ? empty : undefined) as T | undefined,
      write: vi.fn(),
    },
  });
  expect(getClient).not.toHaveBeenCalled();
  expect(result.content.map(({ id }) => id)).toEqual([snapshot.data.results[0].id]);
  expect(result.content[0].provenance).toMatchObject({ mode: "cache", requestId: snapshot.metadata.requestId });
  expect(result.analyses[0].relevance).toBeGreaterThan(0);
});

it("requires both a requested topic and instructional evidence for a different learning task", () => {
  const input = { intent: interpretIntentSync({ rawIntent: "I want to learn pottery." }).intent, preferences: {} };
  const { tasks } = planDiscovery(input);
  const tutorial = tasks.find(({ instructionalTopic }) => instructionalTopic === "Pottery")!;
  expect(matchTask(tutorial, "Pottery tutorial: how to center clay on the wheel")).toMatchObject({ matches: ["pottery"] });
  expect(matchTask(tutorial, "Pottery fair on Saturday")).toBeNull();
  expect(matchTask(tutorial, "Watercolor tutorial")).toBeNull();
});
