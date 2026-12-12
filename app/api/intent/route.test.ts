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

  it("returns 400 for invalid project payloads", async () => {
    const res = await postOutcome(
      new Request("http://localhost/api/outcome", {
        method: "POST",
        body: JSON.stringify({ project: { invalid: true } }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
