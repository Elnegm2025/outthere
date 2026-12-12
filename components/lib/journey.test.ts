import { describe, expect, it } from "vitest";
import type { Outcome, SocialContent } from "@/lib/contracts";
import { applyPreferenceDefaults, emptyDiscovery, markdownFor, moveItem, orderContent, retainDiscovery } from "./journey";
import { selectOutcomeSource, separatePersonalNotes } from "./outcomeEvidence";
import { themeFor } from "./themes";

function post(id: string): SocialContent {
  return {
    id, platform: "tiktok", creator: { handle: id, displayName: null }, publishedAt: "2026-01-01",
    viewsCount: 1, thumbnailUrl: null, frames: [], captionExcerpt: null, transcriptExcerpt: null, ocrExcerpt: null,
    originalUrl: null, embedUrl: null, provenance: { provider: "oriane", requestId: "r1", mode: "cache", retrievedAt: "2026-01-01" },
  };
}

describe("project journey helpers", () => {
  it("applies explicit false and zero overrides while only passing current schema fields", () => {
    expect(applyPreferenceDefaults({ controls: [
      { id: "quiet", label: "Quiet", type: "toggle" },
      { id: "budget", label: "Budget", type: "number" },
    ] }, { quiet: true, budget: 30, irrelevant: "never" }, { quiet: false, budget: 0 })).toEqual({ quiet: false, budget: 0 });
    expect(applyPreferenceDefaults({ controls: [] }, { irrelevant: 1 }, {})).toEqual({});
  });

  it("orders genuine results by their rank while ignoring unknown ranking IDs", () => {
    const items = [post("a"), post("b"), post("c")];
    const ranking = [{ contentId: "missing", score: 1, signals: [] }, { contentId: "c", score: .9, signals: [] }];
    expect(orderContent(items, ranking).map(({ id }) => id)).toEqual(["c", "a", "b"]);
    expect(orderContent([], ranking)).toEqual([]);
  });

  it("retains old evidence and prefers updated records without duplicates", () => {
    const previous = { ...emptyDiscovery, content: [post("citation"), post("known")] };
    const refreshed = { ...post("known"), viewsCount: 8 };
    expect(retainDiscovery(previous, { ...emptyDiscovery, content: [refreshed] }).content).toEqual([refreshed, post("citation")]);
    expect(retainDiscovery(previous, emptyDiscovery).content).toEqual(previous.content);
  });

  it("moves an item by one place without changing the input or crossing boundaries", () => {
    const items = ["a", "b", "c"];
    expect(moveItem(items, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(items, 2, 1)).toBe(items);
    expect(moveItem([], 0, 1)).toEqual([]);
  });

  it("exports task completion and evidence links, including the empty board case", () => {
    const outcome: Outcome = {
      id: "o1", title: "Learn to cook", type: "learning_journey",
      sections: [{ id: "s1", title: "First steps", supportingContentIds: [], items: [{
        id: "i1", title: "Pasta", supportingContentIds: [], tasks: [{
          id: "t1", title: "Make dough", completed: true, supportingContentIds: ["p1"],
        }],
      }] }],
    };
    expect(markdownFor(outcome, (id) => `example.com/${id}`)).toContain("- [x] Make dough\n\n  Sources: example.com/p1");
    expect(markdownFor({ ...outcome, sections: [] }, (id) => id)).toBe("# Learn to cook");
  });

  it("defaults to the first supporting post and rejects a missing collection", () => {
    const sources = [post("first"), post("second")];
    expect(selectOutcomeSource(sources, "")).toBe(sources[0]);
    expect(selectOutcomeSource(sources, "removed")).toBe(sources[0]);
    expect(selectOutcomeSource(sources, "second")).toBe(sources[1]);
    expect(selectOutcomeSource([], "removed")).toBeUndefined();
  });

  it("separates legacy unsourced items from evidence-backed items without losing note text", () => {
    const sourced = { id: "kept", title: "Pasta", supportingContentIds: ["p1"], tasks: [] };
    const unsourced = {
      id: "legacy", title: "Remember lemons", description: "Buy locally", supportingContentIds: [],
      tasks: [{ id: "task", title: "Get two", completed: true, supportingContentIds: [] }],
    };
    const original = {
      id: "board", type: "learning_journey" as const, title: "Italian cooking",
      personalNotes: [{ id: "note", text: "My note" }],
      sections: [{ id: "section", title: "Ingredients", items: [sourced, unsourced], supportingContentIds: [] }],
    };
    const normalized = separatePersonalNotes(original);
    expect(normalized.sections[0].items).toEqual([sourced]);
    expect(normalized.personalNotes).toEqual([
      { id: "note", text: "My note" }, { id: "legacy", text: "Remember lemons\nBuy locally\n[x] Get two" },
    ]);
    expect(original.sections[0].items).toHaveLength(2);
    expect(separatePersonalNotes(normalized)).toEqual(normalized);
  });

  it("maps open-ended domains without assigning a theme to unrelated words", () => {
    expect(themeFor("interior_design")).toBe("interior");
    expect(themeFor("TRAVEL")).toBe("travel");
    expect(themeFor("science")).toBe("default");
  });
});
