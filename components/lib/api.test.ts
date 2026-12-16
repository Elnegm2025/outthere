import { afterEach, describe, expect, it, vi } from "vitest";
import { postDiscover, postIntent, postRealityCheck } from "./api";
import type { Intent } from "@/lib/contracts";

const intent: Intent = {
  rawIntent: "Learn Italian cooking", goal: "Learn Italian cooking", domain: "cooking",
  constraints: {}, preferences: {}, discoveryTasks: [], outcomeType: "learning_journey",
  confidence: 1, clarifications: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("frontend API client", () => {
  it("posts the exact intent payload and returns the response", async () => {
    const result = { ok: true, data: { intent, preferenceSchema: { controls: [] } } };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(result));
    vi.stubGlobal("fetch", fetchMock);
    const body = { rawIntent: intent.rawIntent, answers: { startingPoint: "beginner" } };
    await expect(postIntent(body)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith("/api/intent", expect.objectContaining({ method: "POST", body: JSON.stringify(body) }));
  });

  it("preserves an empty feed instead of creating content", async () => {
    const result = { ok: true, data: { content: [], analyses: [], clusters: [], plan: { tasks: [] }, ranking: [] } };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(result));
    vi.stubGlobal("fetch", fetchMock);
    await expect(postDiscover({ intent, preferences: {} })).resolves.toEqual(result);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/discover");
  });

  it("reuses complete cached evidence only for the same discovery inputs and lets retry bypass it", async () => {
    const result = { ok: true, data: {
      content: [{ id: "recorded-post", provenance: { mode: "cache" } }],
      analyses: [], clusters: [], plan: { tasks: [] }, ranking: [],
    } };
    const limited = { ...result, data: { ...result.data, liveAvailability: { reason: "credit_ceiling", message: "Limit reached" } } };
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(Response.json(result)));
    vi.stubGlobal("fetch", fetchMock);
    const body = { intent, preferences: { budget: 50, setting: "home" } };
    await expect(postDiscover(body)).resolves.toEqual(result);
    await expect(postDiscover({ ...body, preferences: { setting: "home", budget: 50 } })).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await postDiscover({ ...body, preferences: { budget: 60, setting: "home" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockImplementationOnce(() => Promise.resolve(Response.json(limited)));
    await expect(postDiscover(body, undefined, true)).resolves.toEqual(limited);
    await expect(postDiscover(body)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("preserves the Reality Check stub error verbatim", async () => {
    const result = { ok: false, error: { code: "not_implemented", message: "Reality Check is not available yet." } };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(result, { status: 501 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(postRealityCheck({ intent, contentId: "selected-post" })).resolves.toEqual(result);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/reality-check");
  });

  it("reports non-JSON and network failures honestly", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("Bad gateway", { status: 502 })).mockRejectedValueOnce(new Error("Network down"));
    vi.stubGlobal("fetch", fetchMock);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(postIntent({ rawIntent: intent.rawIntent })).resolves.toMatchObject({ ok: false, error: { code: "unavailable" } });
    }
  });
});
