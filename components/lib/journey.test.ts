import { describe, expect, it } from "vitest";
import type { Outcome, Project, SocialContent } from "@/lib/contracts";
import { interpretIntentSync } from "../../lib/intent/interpreter";
import { applyReaction } from "../../lib/ranking/reactions";
import { applyPreferenceDefaults, dedupePreferenceControls, emptyDiscovery, markdownFor, moveItem, orderContent, rankProject, retainDiscovery, shouldSkipPreferences, updatePreference } from "./journey";
import { refreshProjectOutcome, selectOutcomeSource, separatePersonalNotes } from "./outcomeEvidence";
import type { OutcomeWithNotes } from "./outcomeEvidence";
import { themeFor } from "./themes";

function post(id: string): SocialContent {
  return {
    id, platform: "tiktok", creator: { handle: id, displayName: null }, publishedAt: "2026-01-01",
    viewsCount: 1, thumbnailUrl: null, frames: [], captionExcerpt: null, transcriptExcerpt: null, ocrExcerpt: null,
    originalUrl: null, embedUrl: null, provenance: { provider: "oriane", requestId: "r1", mode: "cache", retrievedAt: "2026-01-01" },
  };
}

function projectWithPosts(): Project {
  const { intent } = interpretIntentSync({ rawIntent: "Plan 5 days in Bali" });
  return {
    id: "bali", title: "Bali", intent, preferences: {},
    discovery: { ...emptyDiscovery, content: [post("a"), post("b"), post("c")] },
    reactions: [], savedContentIds: [], outcome: null, createdAt: "2026-01-01", updatedAt: "2026-01-01",
  };
}

describe("project journey helpers", () => {
  it("applies explicit false and zero overrides while only passing current schema fields", () => {
    expect(applyPreferenceDefaults({ controls: [
      { id: "quiet", label: "Quiet", type: "toggle" },
      { id: "budget", label: "Budget", type: "number" },
    ] }, { constraints: { quiet: true, irrelevant: "never" }, preferences: { budget: 30 } }, { quiet: false, budget: 0 })).toEqual({ quiet: false, budget: 0 });
    expect(applyPreferenceDefaults({ controls: [] }, { constraints: { irrelevant: 1 }, preferences: {} }, {})).toEqual({});
  });

  it("prepopulates the shared interpreter's Bali destination and duration", () => {
    const { intent, preferenceSchema } = interpretIntentSync({ rawIntent: "Plan 5 days in Bali" });
    expect(applyPreferenceDefaults(preferenceSchema, intent, {})).toMatchObject({ destination: "Bali", durationDays: 5 });
    expect(applyPreferenceDefaults(preferenceSchema, { ...intent, preferences: { durationDays: 7 } }, {
      destination: "Lombok",
    })).toMatchObject({ destination: "Lombok", durationDays: 7 });
  });

  it.each([
    "Plan a slow Bali escape with beautiful landscapes and locally owned places to stay.",
    "I want a Japandi living room makeover",
    "Plan an unusual date night",
  ])("shows only one input per question for %s", (rawIntent) => {
    const { intent, preferenceSchema } = interpretIntentSync({ rawIntent });
    const { controls, clarifications } = dedupePreferenceControls(preferenceSchema, intent.clarifications);
    const ids = [...controls, ...clarifications].map(({ id }) => id);
    expect(ids.filter((id) => id === "budget")).toHaveLength(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps an overlapping required control and handles empty inputs", () => {
    const { intent, preferenceSchema } = interpretIntentSync({ rawIntent: "Plan a trip" });
    const { controls, clarifications } = dedupePreferenceControls(preferenceSchema, [
      { id: "destination", question: "Where?", options: [] },
    ]);
    expect(controls.find(({ id }) => id === "destination")?.required).toBe(true);
    expect(clarifications).toEqual([]);
    expect(shouldSkipPreferences({ ...intent, clarifications }, preferenceSchema, { destination: "   " })).toBe(false);
    expect(dedupePreferenceControls({ controls: [] }, [])).toEqual({ controls: [], clarifications: [] });
  });

  it("skips only when required values and clarifications are resolved", () => {
    const { intent, preferenceSchema } = interpretIntentSync({ rawIntent: "Plan five days in Bali focused on nightlife" });
    expect(shouldSkipPreferences(intent, preferenceSchema, {})).toBe(false);
    expect(shouldSkipPreferences(intent, preferenceSchema, { budget: "moderate" })).toBe(true);
    expect(shouldSkipPreferences(intent, preferenceSchema, { budget: "moderate", destination: "" })).toBe(false);
  });

  it("updates one answer at a time, preserving prefilled, other edited, and deliberately cleared values", () => {
    const { intent, preferenceSchema } = interpretIntentSync({
      rawIntent: "Plan five days in Bali with friends focused on food under USD 800",
    });
    const initial = { budget: "luxury", pace: "relaxed" };
    const overrides = updatePreference(updatePreference(initial, "durationDays", 6), "budget");
    expect(initial).toEqual({ budget: "luxury", pace: "relaxed" });
    expect(applyPreferenceDefaults(preferenceSchema, intent, overrides)).toMatchObject({
      destination: "Bali", durationDays: 6, budget: "", pace: "relaxed", companions: "friends", interests: ["food"],
    });
  });

  it("ranks the serialized project after a reaction and handles no posts", () => {
    const project = projectWithPosts();
    const [first] = rankProject(project);
    const rejected = applyReaction(project, {
      id: "reject", type: "not_my_vibe", contentId: first.contentId, createdAt: "2026-01-02",
    });
    expect(rankProject(JSON.parse(JSON.stringify(rejected)))[0].contentId).not.toBe(first.contentId);
    expect(rankProject({ ...project, discovery: emptyDiscovery })).toEqual([]);
  });

  it("refreshes from real sources while preserving replacements, completion, order, removals and personal notes", () => {
    const project = projectWithPosts();
    const { outcome: previous } = refreshProjectOutcome(project);
    const [first, second, third] = previous.sections.flatMap(({ items }) => items);
    const firstSectionId = previous.sections.find(({ items }) => items.some(({ id }) => id === first.id))!.id;
    const personalNotes = [{ id: "note", text: "Book time off" }];
    const outcome: OutcomeWithNotes = {
      ...previous, personalNotes, removedItemIds: [third.id], itemOrder: { [firstSectionId]: [first.id] },
      sections: previous.sections.map((section) => ({
        ...section,
        items: section.items.filter(({ id }) => id !== third.id).map((item) => item.id === first.id
          ? { ...item, origin: "user", title: "My replacement", supportingContentIds: ["c"], tasks: [] }
          : { ...item, tasks: item.tasks.map((task) => ({ ...task, completed: true })) }),
      })),
    };
    const { outcome: updated } = refreshProjectOutcome({
      ...project, outcome, discovery: { ...project.discovery, content: [...project.discovery.content, post("new")] },
    });
    const items = updated.sections.flatMap(({ items }) => items);
    expect(updated.personalNotes).toEqual(personalNotes);
    expect(updated.sections.find(({ id }) => id === firstSectionId)?.items[0].id).toBe(first.id);
    expect(items.find(({ id }) => id === first.id)).toMatchObject({ title: "My replacement", supportingContentIds: ["c"] });
    expect(items.find(({ id }) => id === second.id)?.tasks[0].completed).toBe(true);
    expect(items.some(({ id }) => id === third.id)).toBe(false);
    expect(items.some(({ supportingContentIds }) => supportingContentIds.includes("new"))).toBe(true);
    expect(() => refreshProjectOutcome({ ...project, outcome, discovery: emptyDiscovery })).toThrow("Discover a supporting post");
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
