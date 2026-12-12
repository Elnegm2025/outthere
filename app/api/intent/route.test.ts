import { describe, expect, it, vi } from "vitest";
import { interpretIntentSync } from "../../../lib/intent/interpreter";
import { createProjectFromIntent } from "../../../lib/projects/store";
import { POST as postIntent } from "./route";
import { POST as postOutcome } from "../outcome/route";

describe("/api/intent", () => {
  it("interprets valid intent requests without performing network calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const req = new Request("http://localhost/api/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawIntent: "I want to redesign my apartment in Japandi style",
          answers: { budget: "moderate", renterFriendly: true },
        }),
      });

      const res = await postIntent(req);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res.status).toBe(200);

      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.data.intent.domain).toBe("interior_design");
      expect(json.data.intent.outcomeType).toBe("mood_board");
      expect(json.data.intent.constraints.renterFriendly).toBe(true);
      expect(json.data.preferenceSchema.controls.length).toBeGreaterThan(0);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("rejects malformed JSON, empty rawIntent, and invalid answers with HTTP 400", async () => {
    const badJson = await postIntent(
      new Request("http://localhost/api/intent", { method: "POST", body: "not-json" }),
    );
    expect(badJson.status).toBe(400);

    const emptyIntent = await postIntent(
      new Request("http://localhost/api/intent", {
        method: "POST",
        body: JSON.stringify({ rawIntent: "   " }),
      }),
    );
    expect(emptyIntent.status).toBe(400);

    const badAnswers = await postIntent(
      new Request("http://localhost/api/intent", {
        method: "POST",
        body: JSON.stringify({ rawIntent: "Trip to Bali", answers: { budget: { nested: true } } }),
      }),
    );
    expect(badAnswers.status).toBe(400);
  });
});

describe("/api/outcome", () => {
  it("builds and refines an outcome for a valid project", async () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on food" });
    const project = createProjectFromIntent(intent);

    const res = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, refineNote: "focus on quiet local warungs" }),
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.outcome.type).toBe("itinerary");
    expect(json.data.adaptation.reactionCount).toBe(1);
  });

  it("returns 400 for invalid project payloads, missing outcomeType, null discovery items, and invalid ranking", async () => {
    const res = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: { invalid: true } }),
      }),
    );
    expect(res.status).toBe(400);

    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on food" });
    const validProject = createProjectFromIntent(intent);

    // Missing intent.outcomeType
    const missingOutcomeType = {
      ...validProject,
      intent: { ...validProject.intent, outcomeType: undefined },
    };
    const resMissingType = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: missingOutcomeType }),
      }),
    );
    expect(resMissingType.status).toBe(400);
    const jsonMissingType = await resMissingType.json();
    expect(jsonMissingType.ok).toBe(false);
    expect(jsonMissingType.error.code).toBe("invalid_request");

    // discovery.content: [null] must return 400, never 500
    const nullContentProject = {
      ...validProject,
      discovery: { ...validProject.discovery, content: [null] },
    };
    const resNullContent = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: nullContentProject }),
      }),
    );
    expect(resNullContent.status).toBe(400);
    const jsonNullContent = await resNullContent.json();
    expect(jsonNullContent.ok).toBe(false);
    expect(jsonNullContent.error.code).toBe("invalid_request");

    // Malformed ranking entry
    const resBadRanking = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: validProject, ranking: [null] }),
      }),
    );
    expect(resBadRanking.status).toBe(400);
  });

  it("incorporates refineNote into ranking and removes rejected sources from existing outcomes", async () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on nightlife and food" });
    const project = createProjectFromIntent(intent);
    project.discovery = {
      content: [
        {
          id: "cnt_club",
          platform: "tiktok",
          creator: { handle: "partybali", displayName: null },
          publishedAt: "2026-06-01T00:00:00.000Z",
          viewsCount: 50000,
          thumbnailUrl: null,
          frames: [],
          captionExcerpt: "Crowded Canggu beach club party",
          transcriptExcerpt: null,
          ocrExcerpt: null,
          originalUrl: "https://example.com/club",
          embedUrl: null,
          provenance: { provider: "oriane", requestId: "req_1", mode: "live", retrievedAt: "2026-12-12T00:00:00.000Z" },
        },
        {
          id: "cnt_warung",
          platform: "youtube",
          creator: { handle: "ubudeats", displayName: null },
          publishedAt: "2026-06-02T00:00:00.000Z",
          viewsCount: 3000,
          thumbnailUrl: null,
          frames: [],
          captionExcerpt: "Quiet local warung food in Ubud",
          transcriptExcerpt: "Authentic local warung dishes",
          ocrExcerpt: null,
          originalUrl: "https://example.com/warung",
          embedUrl: null,
          provenance: { provider: "oriane", requestId: "req_2", mode: "live", retrievedAt: "2026-12-12T00:00:00.000Z" },
        },
      ],
      analyses: [
        { contentId: "cnt_club", relevance: 0.85, reason: "Beach club", tags: ["nightlife", "club"], claims: [], entities: [] },
        { contentId: "cnt_warung", relevance: 0.85, reason: "Local warung", tags: ["food", "warung", "quiet"], claims: [], entities: [] },
      ],
      clusters: [],
    };

    // 1. Refinement note should boost cnt_warung in returned ranking
    const refineRes = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project, refineNote: "quiet warung food" }),
      }),
    );
    expect(refineRes.status).toBe(200);
    const refineJson = await refineRes.json();
    expect(refineJson.data.ranking[0].contentId).toBe("cnt_warung");

    // 2. Existing outcome with a newly added not_my_vibe reaction drops cnt_club even without refineNote
    const projectWithExistingOutcome = {
      ...project,
      outcome: refineJson.data.outcome,
      reactions: [
        { id: "rx_rej", type: "not_my_vibe" as const, contentId: "cnt_club", createdAt: "2026-12-12T09:30:00.000Z" },
      ],
    };
    const rejectRes = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: projectWithExistingOutcome }),
      }),
    );
    expect(rejectRes.status).toBe(200);
    const rejectJson = await rejectRes.json();
    const allSupportingIds = rejectJson.data.outcome.sections.flatMap(
      (s: { supportingContentIds: string[] }) => s.supportingContentIds,
    );
    expect(allSupportingIds).not.toContain("cnt_club");
    expect(allSupportingIds).toContain("cnt_warung");
  });
});
