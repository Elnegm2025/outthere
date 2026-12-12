import { describe, expect, it } from "vitest";
import type { ContentAnalysis, DiscoveryResult, Project } from "../contracts";
import { interpretIntentSync } from "../intent/interpreter";
import { createProjectFromIntent } from "../projects/store";
import { rankContent } from "../ranking/ranker";
import { buildOutcome } from "./builder";
import { exportOutcomeJson, exportOutcomeMarkdown } from "./export";
import {
  addOutcomeItem,
  addOutcomeSection,
  addOutcomeTask,
  mergeOutcomePreservingEdits,
  moveOutcomeItem,
  refineOutcome,
  removeOutcomeItem,
  removeOutcomeSection,
  reorderOutcomeItems,
  replaceOutcomeItem,
  requestItemAlternatives,
  toggleOutcomeTask,
  updateOutcomeItem,
} from "./operations";

function makeSampleDiscovery(ids: string[], tagSets: string[][]): DiscoveryResult {
  const content = ids.map((id, idx) => ({
    id,
    platform: idx % 2 === 0 ? ("tiktok" as const) : ("youtube" as const),
    creator: { handle: `creator_${id}`, displayName: `Creator ${idx + 1}` },
    publishedAt: "2026-08-01T12:00:00.000Z",
    viewsCount: 12_000 + idx * 500,
    thumbnailUrl: null,
    frames: [],
    captionExcerpt: `Real walkthrough covering ${tagSets[idx].join(" ")}`,
    transcriptExcerpt: `Detailed notes on ${tagSets[idx].join(" ")}`,
    ocrExcerpt: null,
    originalUrl: `https://example.com/${id}`,
    embedUrl: null,
    provenance: {
      provider: "oriane" as const,
      requestId: `req_${id}`,
      mode: "live" as const,
      retrievedAt: "2026-12-12T09:00:00.000Z",
    },
  }));

  const analyses: ContentAnalysis[] = ids.map((id, idx) => ({
    contentId: id,
    relevance: 0.9 - idx * 0.05,
    reason: `Covers ${tagSets[idx].join(", ")}.`,
    tags: tagSets[idx],
    claims: [
      {
        id: `claim_${id}`,
        text: `Creator highlights ${tagSets[idx][0]} benefits and setup.`,
        evidence: [
          {
            id: `ev_${id}`,
            kind: "creator_statement" as const,
            contentId: id,
            source: "transcript" as const,
            text: `Detailed notes on ${tagSets[idx].join(" ")}`,
          },
        ],
      },
    ],
    entities: [
      {
        id: `ent_${id}`,
        name: `${tagSets[idx][0].toUpperCase()} Pick`,
        kind: "concept",
        supportingContentIds: [id],
      },
    ],
  }));

  return {
    content,
    analyses,
    clusters: ids.map((id, idx) => ({
      id: `clu_${id}`,
      label: `${tagSets[idx][0]} collection`,
      entities: analyses[idx].entities,
      supportingContentIds: [id],
    })),
  };
}

describe("outcome builder, operations, and export", () => {
  it("builds genuinely different outcome types and sections for Bali, Japandi apartment, and date night", () => {
    const baliIntent = interpretIntentSync({ rawIntent: "I want five days in Bali focused on nightlife and food" }).intent;
    const japandiIntent = interpretIntentSync({ rawIntent: "I want to redesign my apartment in Japandi style" }).intent;
    const dateIntent = interpretIntentSync({ rawIntent: "I want to plan an unforgettable date night" }).intent;

    const baliProject: Project = {
      ...createProjectFromIntent(baliIntent),
      discovery: makeSampleDiscovery(["c1", "c2"], [["stay", "ubud"], ["food", "cafe"]]),
    };
    const japandiProject: Project = {
      ...createProjectFromIntent(japandiIntent),
      discovery: makeSampleDiscovery(["j1", "j2"], [["japandi", "wood"], ["lighting", "lamp"]]),
    };
    const dateProject: Project = {
      ...createProjectFromIntent(dateIntent),
      discovery: makeSampleDiscovery(["d1", "d2"], [["romantic", "sunset"], ["cocktail", "speakeasy"]]),
    };

    const baliOutcome = buildOutcome(baliProject, rankContent({ intent: baliIntent, preferences: {} }, baliProject.discovery));
    const japandiOutcome = buildOutcome(japandiProject, rankContent({ intent: japandiIntent, preferences: {} }, japandiProject.discovery));
    const dateOutcome = buildOutcome(dateProject, rankContent({ intent: dateIntent, preferences: {} }, dateProject.discovery));

    expect(baliOutcome.type).toBe("itinerary");
    expect(baliOutcome.sections.some((s) => s.title.startsWith("Day 1"))).toBe(true);
    expect(baliOutcome.sections.some((s) => s.title.startsWith("Day 5"))).toBe(true);

    expect(japandiOutcome.type).toBe("mood_board");
    expect(japandiOutcome.sections.some((s) => s.title.toLowerCase().includes("lighting"))).toBe(true);

    expect(dateOutcome.type).toBe("experience_plan");
    expect(dateOutcome.sections.some((s) => s.title.toLowerCase().includes("mood"))).toBe(true);

    // Supporting social content IDs are retained on items and tasks
    const allJapandiItems = japandiOutcome.sections.flatMap((s) => s.items);
    expect(allJapandiItems.length).toBe(2);
    for (const item of allJapandiItems) {
      expect(item.supportingContentIds.length).toBeGreaterThan(0);
      expect(item.tasks[0].supportingContentIds).toEqual(item.supportingContentIds);
    }
  });

  it("supports full edit operations, alternatives request, refinement, and Markdown/JSON export", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want to redesign my apartment in Japandi style" });
    const discovery = makeSampleDiscovery(["j1", "j2"], [["japandi", "wood"], ["lighting", "lamp"]]);
    let project: Project = { ...createProjectFromIntent(intent), discovery };
    const ranking = rankContent({ intent, preferences: {} }, discovery);
    let outcome = buildOutcome(project, ranking);

    const firstSectionId = outcome.sections[0].id;
    const secondSectionId = outcome.sections[1].id;

    // Add item
    outcome = addOutcomeItem(outcome, firstSectionId, {
      id: "custom-1",
      title: "Oak floating shelf",
      description: "Inspired by @creator_j1",
      supportingContentIds: ["j1"],
      tasks: [{ id: "t-custom-1", title: "Measure wall width", completed: false, supportingContentIds: ["j1"] }],
    });
    expect(outcome.sections[0].items.some((i) => i.id === "custom-1")).toBe(true);

    // Toggle task
    outcome = toggleOutcomeTask(outcome, firstSectionId, "custom-1", "t-custom-1");
    expect(
      outcome.sections[0].items.find((i) => i.id === "custom-1")?.tasks[0].completed,
    ).toBe(true);

    // Reorder when 2+ items exist
    if (outcome.sections[0].items.length >= 2) {
      const beforeFirst = outcome.sections[0].items[0].id;
      outcome = reorderOutcomeItems(outcome, firstSectionId, 0, 1);
      expect(outcome.sections[0].items[1].id).toBe(beforeFirst);
    }

    // Move across sections
    outcome = moveOutcomeItem(outcome, firstSectionId, secondSectionId, "custom-1", 0);
    expect(outcome.sections[1].items[0].id).toBe("custom-1");

    // Replace item
    outcome = replaceOutcomeItem(outcome, secondSectionId, "custom-1", {
      id: "custom-2",
      title: "Birch pegboard shelf",
      supportingContentIds: ["j2"],
      tasks: [],
    });
    expect(outcome.sections[1].items[0].id).toBe("custom-2");

    // Request item alternatives
    project = { ...project, outcome };
    const altResult = requestItemAlternatives(project, secondSectionId, "custom-2");
    expect(altResult.followUpTask.label).toContain("Birch pegboard shelf");
    expect(altResult.project.reactions.some((r) => r.type === "alternatives")).toBe(true);

    // Remove item
    outcome = removeOutcomeItem(outcome, secondSectionId, "custom-2");
    expect(outcome.sections[1].items.some((i) => i.id === "custom-2")).toBe(false);

    // Refine outcome
    const refinedProject = refineOutcome({ ...project, outcome }, ranking, "more renter friendly lighting");
    expect(refinedProject.outcome).not.toBeNull();
    expect(refinedProject.reactions.some((r) => r.type === "refine")).toBe(true);

    // Export Markdown & JSON with genuine creator attribution
    const md = exportOutcomeMarkdown(refinedProject);
    expect(md).toContain("@creator_j1");
    expect(md).toContain("https://example.com/j1");
    expect(md).toContain("req_j1");

    const json = JSON.parse(exportOutcomeJson(refinedProject));
    expect(json.schemaVersion).toBe(1);
    expect(json.sources.length).toBeGreaterThan(0);
    expect(json.sources[0].provenance.provider).toBe("oriane");
  });

  it("preserves user-added sections, user-edited items, custom tasks, and supportingContentIds on refineOutcome", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want to redesign my apartment in Japandi style" });
    const discovery = makeSampleDiscovery(["j1", "j2"], [["japandi", "wood"], ["lighting", "lamp"]]);
    const baseProject: Project = { ...createProjectFromIntent(intent), discovery };
    const ranking = rankContent({ intent, preferences: {} }, discovery);
    let outcome = buildOutcome(baseProject, ranking);

    const firstSectionId = outcome.sections[0].id;
    const generatedItem = outcome.sections.flatMap((s) => s.items)[0];
    const generatedSectionId = outcome.sections.find((s) => s.items.some((i) => i.id === generatedItem.id))!.id;

    // 1. Hand-edit a generated item
    outcome = updateOutcomeItem(outcome, generatedSectionId, generatedItem.id, {
      title: "My custom edited wood palette",
    });
    // 2. Add a custom item with supportingContentIds
    outcome = addOutcomeItem(outcome, firstSectionId, {
      id: "user-item-1",
      title: "Linen floor-to-ceiling curtains",
      supportingContentIds: ["j1"],
      tasks: [{ id: "user-task-1", title: "Order fabric swatches", completed: true, supportingContentIds: ["j1"] }],
    });
    // 3. Add a custom task to another item (or same)
    outcome = addOutcomeTask(outcome, firstSectionId, "user-item-1", {
      id: "user-task-2",
      title: "Measure ceiling track",
      completed: false,
      supportingContentIds: ["j1"],
    });
    // 4. Add a custom section
    outcome = addOutcomeSection(outcome, {
      id: "user-section-shopping",
      title: "Local Shopping List",
      supportingContentIds: ["j2"],
      items: [
        {
          id: "user-shop-1",
          title: "Noguchi-style paper lantern",
          supportingContentIds: ["j2"],
          tasks: [],
        },
      ],
    });

    const refined = refineOutcome({ ...baseProject, outcome }, ranking, "warmer wood tones");
    expect(refined.outcome).not.toBeNull();

    const allItems = refined.outcome!.sections.flatMap((s) => s.items);
    expect(allItems.find((i) => i.id === generatedItem.id)?.title).toBe("My custom edited wood palette");

    const preservedUserItem = allItems.find((i) => i.id === "user-item-1");
    expect(preservedUserItem).toBeDefined();
    expect(preservedUserItem?.supportingContentIds).toEqual(["j1"]);
    expect(preservedUserItem?.tasks.map((t) => t.id)).toEqual(["user-task-1", "user-task-2"]);

    const preservedSection = refined.outcome!.sections.find((s) => s.id === "user-section-shopping");
    expect(preservedSection).toBeDefined();
    expect(preservedSection?.supportingContentIds).toEqual(["j2"]);
    expect(preservedSection?.items[0].title).toBe("Noguchi-style paper lantern");
  });

  it("creates sections covering trips longer than 7 days (e.g. 10-day itinerary)", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want 10 days in Bali focused on food and nature" });
    const project = createProjectFromIntent(intent);
    const outcome = buildOutcome(project, []);

    expect(outcome.type).toBe("itinerary");
    expect(outcome.sections.some((s) => s.id === "day-10")).toBe(true);
    expect(outcome.sections.some((s) => s.id === "practical-notes")).toBe(true);
  });

  it("preserves user deletions (tombstones) and item reordering across repeated refinements", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want to redesign my apartment in Japandi style" });
    // Put 3 items all matching lighting so they land in the same section [a, b, c]
    const discovery = makeSampleDiscovery(
      ["a", "b", "c"],
      [
        ["lighting", "lamp", "warm"],
        ["lighting", "lantern", "ambient"],
        ["lighting", "cozy", "lamp"],
      ],
    );
    const baseProject: Project = { ...createProjectFromIntent(intent), discovery };
    const ranking = rankContent({ intent, preferences: {} }, discovery);
    let outcome = buildOutcome(baseProject, ranking);

    const lightingSection = outcome.sections.find((s) => s.id === "lighting-atmosphere")!;
    expect(lightingSection.items).toHaveLength(3);
    const [itemA, itemB, itemC] = lightingSection.items;

    // Delete generated item `a` and reorder [b, c] -> [c, b]
    outcome = removeOutcomeItem(outcome, lightingSection.id, itemA.id);
    outcome = reorderOutcomeItems(outcome, lightingSection.id, 0, 1);

    const afterEditIds = outcome.sections
      .find((s) => s.id === lightingSection.id)!
      .items.map((i) => i.id);
    expect(afterEditIds).toEqual([itemC.id, itemB.id]);

    // Refine once
    const refined1 = refineOutcome({ ...baseProject, outcome }, ranking, "warmer ambient lamps");
    const afterRefine1Ids = refined1.outcome!.sections
      .find((s) => s.id === lightingSection.id)!
      .items.map((i) => i.id);
    expect(afterRefine1Ids).toEqual([itemC.id, itemB.id]);

    // Refine a second time to verify tombstones and ordering persist across multiple refinements
    const refined2 = refineOutcome(refined1, ranking, "paper lantern glow");
    const afterRefine2Ids = refined2.outcome!.sections
      .find((s) => s.id === lightingSection.id)!
      .items.map((i) => i.id);
    expect(afterRefine2Ids).toEqual([itemC.id, itemB.id]);
  });

  it("rescues kept recommendations and their custom tasks when ranking moves them into a deleted section", () => {
    const previous = {
      id: "out-1",
      type: "itinerary" as const,
      title: "Trip",
      sections: [
        {
          id: "day-1",
          title: "Day 1",
          supportingContentIds: ["c1"],
          items: [
            {
              id: "item-unit-content-c1",
              title: "Cafe A",
              supportingContentIds: ["c1"],
              tasks: [{ id: "task-unit-content-c1-1", title: "Visit", completed: false, supportingContentIds: ["c1"] }],
            },
          ],
        },
        {
          id: "day-2",
          title: "Day 2",
          supportingContentIds: [],
          items: [],
        },
      ],
    };

    const withTask = addOutcomeTask(previous, "day-1", "item-unit-content-c1", {
      id: "custom-task-1",
      title: "Book terrace table",
      completed: false,
      supportingContentIds: ["c1"],
    });
    const afterDeleteDay2 = removeOutcomeSection(withTask, "day-2");

    // Rebuilt outcome moves Cafe A into the deleted day-2 section
    const rebuilt = {
      ...previous,
      sections: [
        { id: "day-1", title: "Day 1", supportingContentIds: [], items: [] },
        {
          id: "day-2",
          title: "Day 2",
          supportingContentIds: ["c1"],
          items: [
            {
              id: "item-unit-content-c1",
              title: "Cafe A",
              supportingContentIds: ["c1"],
              tasks: [{ id: "task-unit-content-c1-1", title: "Visit", completed: false, supportingContentIds: ["c1"] }],
            },
          ],
        },
      ],
    };

    const merged = mergeOutcomePreservingEdits(afterDeleteDay2, rebuilt);
    expect(merged.sections.some((s) => s.id === "day-2")).toBe(false);
    const day1 = merged.sections.find((s) => s.id === "day-1")!;
    expect(day1.items).toHaveLength(1);
    expect(day1.items[0].id).toBe("item-unit-content-c1");
    expect(day1.items[0].tasks.some((t) => t.id === "custom-task-1")).toBe(true);
  });

  it("preserves both recommendations and creator citations when two generated items in a section share an ID", () => {
    const previous = {
      id: "out-2",
      type: "mood_board" as const,
      title: "Board",
      sections: [
        {
          id: "lighting-atmosphere",
          title: "Lighting",
          supportingContentIds: ["ig_ABC", "ig_abc"],
          items: [
            {
              id: "item-unit-content-ig-abc",
              title: "Warm paper lantern",
              supportingContentIds: ["ig_ABC"],
              tasks: [],
            },
            {
              id: "item-unit-content-ig-abc",
              title: "Oak floor lamp",
              supportingContentIds: ["ig_abc"],
              tasks: [],
            },
          ],
        },
      ],
    };

    const merged = mergeOutcomePreservingEdits(previous, previous);
    const section = merged.sections[0];
    expect(section.items).toHaveLength(2);
    expect(section.supportingContentIds).toEqual(expect.arrayContaining(["ig_ABC", "ig_abc"]));
  });
});
