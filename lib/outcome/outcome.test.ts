import { describe, expect, it } from "vitest";
import type { ContentAnalysis, DiscoveryResult, Project } from "../contracts";
import { interpretIntentSync } from "../intent/interpreter";
import { createProjectFromIntent } from "../projects/store";
import { rankContent } from "../ranking/ranker";
import { buildOutcome } from "./builder";
import { exportOutcomeJson, exportOutcomeMarkdown } from "./export";
import {
  addOutcomeItem,
  moveOutcomeItem,
  refineOutcome,
  removeOutcomeItem,
  reorderOutcomeItems,
  replaceOutcomeItem,
  requestItemAlternatives,
  toggleOutcomeTask,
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
});
