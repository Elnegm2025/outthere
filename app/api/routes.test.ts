import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { seededSources } from "../../lib/cache/oriane";
import type { DiscoverRequest, DiscoverResponse, RealityCheckResponse } from "../../lib/contracts";
import { rankContent } from "../../lib/ranking";
import { POST as discover } from "./discover/route";
import { POST as realityCheck } from "./reality-check/route";

vi.mock("server-only", () => ({}));

const discoveryRequest: DiscoverRequest = {
  intent: {
    rawIntent: "I want to redesign my apartment in Japandi style",
    goal: "Redesign my apartment in Japandi style",
    domain: "interior_design",
    constraints: {},
    preferences: {},
    discoveryTasks: [{
      id: "japandi",
      label: "Japandi",
      objective: "Japandi",
      queries: [{ strategy: "caption", text: "Japandi" }],
    }],
    outcomeType: "mood_board",
    confidence: 1,
    clarifications: [],
  },
  preferences: {},
};

function postRequest(body: string) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected network request"));
});

afterEach(() => {
  try {
    expect(globalThis.fetch).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});

it.each([
  ["discovery", discover],
  ["Reality Check", realityCheck],
] as const)("%s rejects malformed and incomplete requests", async (_name, post) => {
  for (const body of ["{", "{}"]) {
    const response = await post(postRequest(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      ok: false,
      error: { code: "invalid_request", message: expect.any(String) },
    });
  }
});

it("returns genuine cached discovery content ranked by the production ranker", async () => {
  const response = await discover(postRequest(JSON.stringify(discoveryRequest)));
  expect(response.status).toBe(200);
  const result: DiscoverResponse = await response.json();
  if (!result.ok) throw new Error(result.error.message);
  const { content, ranking } = result.data;
  const sources = new Map(seededSources().map(({ row, provenance }) => [row.id, provenance]));
  expect(content.length).toBeGreaterThan(1);
  for (const post of content) {
    expect(post.provenance.mode).toBe("cache");
    expect(post.provenance).toEqual(sources.get(post.id));
  }
  expect(ranking).toHaveLength(content.length);
  expect(ranking).toEqual(rankContent(discoveryRequest, result.data));
});

it("compares cached Oriane sources from other creators", async () => {
  const source = seededSources().find(({ row }) => row.profileHandle === "theinteriordesignshow")!;
  const response = await realityCheck(postRequest(JSON.stringify({
    intent: discoveryRequest.intent,
    contentId: source.row.id,
    entityId: discoveryRequest.intent.discoveryTasks[0].id,
  })));
  expect(response.status).toBe(200);
  const result: RealityCheckResponse = await response.json();
  if (!result.ok) throw new Error(result.error.message);
  expect(result.data.status).toBe("compared");
  expect(result.data.content.length).toBeGreaterThan(0);
  expect(result.data.claims.length).toBeGreaterThan(0);
  for (const post of result.data.content) {
    expect(post.creator.handle).not.toBe(source.row.profileHandle);
    expect(post.provenance).toMatchObject({ provider: "oriane", mode: "cache", requestId: expect.stringMatching(/^req_/) });
  }
});
