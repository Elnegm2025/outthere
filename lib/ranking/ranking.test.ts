import { describe, expect, it } from "vitest";
import type { DiscoveryResult, Project, Reaction, SocialContent } from "../contracts";
import { interpretIntentSync } from "../intent/interpreter";
import { createProjectFromIntent } from "../projects/store";
import { buildAdaptationTrace, explainRankedContent, rankContent } from "./ranker";
import { applyReaction, buildFollowUpTasks } from "./reactions";

function makeContent(overrides: Partial<SocialContent> & { id: string }): SocialContent {
  return {
    id: overrides.id,
    platform: overrides.platform ?? "tiktok",
    creator: overrides.creator ?? { handle: `creator_${overrides.id}`, displayName: null },
    publishedAt: overrides.publishedAt ?? "2026-06-15T10:00:00.000Z",
    viewsCount: overrides.viewsCount ?? 5000,
    thumbnailUrl: null,
    frames: overrides.frames ?? [{ url: "https://example.com/frame.jpg", timestampSeconds: 4 }],
    captionExcerpt: overrides.captionExcerpt ?? "Bali food and hidden cafes",
    transcriptExcerpt: overrides.transcriptExcerpt ?? "Here are my favorite spots in Ubud",
    ocrExcerpt: overrides.ocrExcerpt ?? "Ubud local warung",
    originalUrl: `https://example.com/${overrides.id}`,
    embedUrl: null,
    provenance: {
      provider: "oriane",
      requestId: `req_${overrides.id}`,
      mode: "live",
      retrievedAt: "2026-12-12T09:00:00.000Z",
    },
  };
}

function makeBaliDiscovery(): DiscoveryResult {
  const c1 = makeContent({
    id: "cnt_club",
    platform: "tiktok",
    creator: { handle: "partybali", displayName: "Party Bali" },
    viewsCount: 9_500_000,
    captionExcerpt: "Crowded Canggu beach club nightlife party",
    transcriptExcerpt: "Super loud packed beach club in Canggu",
  });
  const c2 = makeContent({
    id: "cnt_club_2",
    platform: "youtube",
    creator: { handle: "nightowl", displayName: "Night Owl" },
    viewsCount: 1_200_000,
    captionExcerpt: "Another crowded beach club party in Canggu",
    transcriptExcerpt: "VIP tables and loud DJ sets all night",
  });
  const c3 = makeContent({
    id: "cnt_food",
    platform: "youtube",
    creator: { handle: "ubud_eats", displayName: "Ubud Eats" },
    viewsCount: 4_200,
    captionExcerpt: "Quiet local warungs and specialty coffee in Ubud Bali",
    transcriptExcerpt: "Best authentic Balinese food away from crowds",
  });
  const c4 = makeContent({
    id: "cnt_food_2",
    platform: "instagram",
    creator: { handle: "slowbali", displayName: "Slow Bali" },
    viewsCount: 1_800,
    captionExcerpt: "Hidden Ubud cafes and sunset dining in Bali",
    transcriptExcerpt: "Peaceful garden cafe with handmade pastries",
  });

  return {
    content: [c1, c2, c3, c4],
    analyses: [
      {
        contentId: "cnt_club",
        relevance: 0.85,
        reason: "Covers Canggu beach club nightlife.",
        tags: ["crowded", "beach-club", "nightlife"],
        claims: [
          {
            id: "cl_1",
            text: "Creator describes the venue as packed after sunset.",
            evidence: [{ id: "ev_1", kind: "creator_statement", contentId: "cnt_club", source: "transcript", text: "Super loud packed beach club" }],
          },
        ],
        entities: [{ id: "ent_canggu_club", name: "Canggu Beach Club", kind: "venue", supportingContentIds: ["cnt_club", "cnt_club_2"] }],
      },
      {
        contentId: "cnt_club_2",
        relevance: 0.82,
        reason: "Shows another crowded beach club in Canggu.",
        tags: ["crowded", "beach-club", "nightlife"],
        claims: [],
        entities: [{ id: "ent_canggu_club", name: "Canggu Beach Club", kind: "venue", supportingContentIds: ["cnt_club", "cnt_club_2"] }],
      },
      {
        contentId: "cnt_food",
        relevance: 0.85,
        reason: "Highlights authentic Ubud warungs and cafes.",
        tags: ["food", "quiet", "ubud", "local"],
        claims: [
          {
            id: "cl_2",
            text: "Creator recommends local warungs away from tourist traffic.",
            evidence: [{ id: "ev_2", kind: "creator_statement", contentId: "cnt_food", source: "transcript", text: "Best authentic Balinese food away from crowds" }],
          },
        ],
        entities: [{ id: "ent_ubud_food", name: "Ubud Local Warungs", kind: "food", supportingContentIds: ["cnt_food", "cnt_food_2"] }],
      },
      {
        contentId: "cnt_food_2",
        relevance: 0.82,
        reason: "Covers quiet garden cafes in Ubud.",
        tags: ["food", "quiet", "ubud", "cafe"],
        claims: [],
        entities: [{ id: "ent_ubud_food", name: "Ubud Local Warungs", kind: "food", supportingContentIds: ["cnt_food", "cnt_food_2"] }],
      },
    ],
    clusters: [
      {
        id: "clu_clubs",
        label: "Canggu Beach Clubs",
        entities: [{ id: "ent_canggu_club", name: "Canggu Beach Club", kind: "venue", supportingContentIds: ["cnt_club", "cnt_club_2"] }],
        supportingContentIds: ["cnt_club", "cnt_club_2"],
      },
      {
        id: "clu_food",
        label: "Ubud Cafes & Warungs",
        entities: [{ id: "ent_ubud_food", name: "Ubud Local Warungs", kind: "food", supportingContentIds: ["cnt_food", "cnt_food_2"] }],
        supportingContentIds: ["cnt_food", "cnt_food_2"],
      },
    ],
  };
}

describe("rankContent and applyReaction", () => {
  it("never treats viewsCount as a quality or reliability signal", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on food" });
    const lowViews = makeContent({
      id: "cnt_low",
      viewsCount: 250,
      creator: { handle: "small_creator", displayName: null },
      captionExcerpt: "Authentic Bali food guide in Ubud",
    });
    const viralViews = makeContent({
      id: "cnt_viral",
      viewsCount: 15_000_000,
      creator: { handle: "huge_creator", displayName: null },
      captionExcerpt: "Authentic Bali food guide in Ubud",
    });

    const discovery: DiscoveryResult = {
      content: [lowViews, viralViews],
      analyses: [
        { contentId: "cnt_low", relevance: 0.8, reason: "Relevant food guide.", tags: ["food", "bali"], claims: [], entities: [] },
        { contentId: "cnt_viral", relevance: 0.8, reason: "Relevant food guide.", tags: ["food", "bali"], claims: [], entities: [] },
      ],
      clusters: [],
    };

    const rankedLow = rankContent(
      { intent, preferences: {} },
      { content: [lowViews], analyses: [discovery.analyses[0]], clusters: [] },
    );
    const rankedViral = rankContent(
      { intent, preferences: {} },
      { content: [viralViews], analyses: [discovery.analyses[1]], clusters: [] },
    );
    expect(rankedLow[0].score).toBe(rankedViral[0].score);

    const combined = rankContent({ intent, preferences: {} }, discovery);
    expect(combined[0].contentId).toBe("cnt_low");
  });

  it("adapts ranking when user rejects crowded nightlife and loves quiet local food", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on nightlife and food" });
    const discovery = makeBaliDiscovery();

    const reactions: Reaction[] = [
      { id: "r1", type: "not_my_vibe", contentId: "cnt_club", createdAt: "2026-12-12T09:05:00.000Z" },
      { id: "r2", type: "love", contentId: "cnt_food", createdAt: "2026-12-12T09:06:00.000Z" },
    ];

    const ranked = rankContent({ intent, preferences: {}, reactions }, discovery);
    expect(ranked.slice(0, 2).map((r) => r.contentId)).toEqual(
      expect.arrayContaining(["cnt_food", "cnt_food_2"]),
    );
    expect(ranked[ranked.length - 1].contentId).toBe("cnt_club");

    const why = explainRankedContent(ranked[0]);
    expect(why.length).toBeGreaterThan(10);

    const trace = buildAdaptationTrace(reactions, discovery, ranked);
    expect(trace.boostedThemes).toContain("food");
    expect(trace.deprioritizedThemes).toContain("crowded");
    expect(trace.excludedContentIds).toContain("cnt_club");
    expect(trace.summary.length).toBeGreaterThan(0);
  });

  it("applies reaction consequences: updates savedContentIds, learned tags, and follow-up DiscoveryTasks", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on nightlife and food" });
    const baseProject: Project = {
      ...createProjectFromIntent(intent),
      discovery: makeBaliDiscovery(),
    };

    const afterSave = applyReaction(baseProject, {
      id: "rx_save",
      type: "save",
      contentId: "cnt_food",
      createdAt: "2026-12-12T09:10:00.000Z",
    });
    expect(afterSave.savedContentIds).toContain("cnt_food");

    const afterMore = applyReaction(afterSave, {
      id: "rx_more",
      type: "more_like_this",
      contentId: "cnt_food",
      createdAt: "2026-12-12T09:11:00.000Z",
    });
    expect(afterMore.intent.discoveryTasks.length).toBeGreaterThan(afterSave.intent.discoveryTasks.length);
    expect(afterMore.preferences.likedTags).toEqual(expect.arrayContaining(["food", "ubud"]));

    const afterAlt = applyReaction(afterMore, {
      id: "rx_alt",
      type: "alternatives",
      contentId: "cnt_club",
      createdAt: "2026-12-12T09:12:00.000Z",
    });
    const altTasks = buildFollowUpTasks(afterMore, {
      id: "rx_alt",
      type: "alternatives",
      contentId: "cnt_club",
      createdAt: "2026-12-12T09:12:00.000Z",
    });
    expect(altTasks).toHaveLength(1);
    expect(afterAlt.intent.discoveryTasks.some((t) => t.id === altTasks[0].id)).toBe(true);

    const afterReject = applyReaction(afterAlt, {
      id: "rx_reject",
      type: "not_my_vibe",
      contentId: "cnt_food",
      createdAt: "2026-12-12T09:13:00.000Z",
    });
    expect(afterReject.savedContentIds).not.toContain("cnt_food");
  });

  it("supports toggling save off and explicit unsave via save reaction", () => {
    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on food" });
    const baseProject: Project = {
      ...createProjectFromIntent(intent),
      discovery: makeBaliDiscovery(),
    };

    const saved = applyReaction(baseProject, {
      id: "rx_s1",
      type: "save",
      contentId: "cnt_food",
      createdAt: "2026-12-12T09:10:00.000Z",
    });
    expect(saved.savedContentIds).toEqual(["cnt_food"]);

    // Second save toggles off
    const toggledOff = applyReaction(saved, {
      id: "rx_s2",
      type: "save",
      contentId: "cnt_food",
      createdAt: "2026-12-12T09:11:00.000Z",
    });
    expect(toggledOff.savedContentIds).toEqual([]);

    // Explicit unsave is idempotent even when not currently saved
    const explicitUnsave = applyReaction(toggledOff, {
      id: "rx_s3",
      type: "save",
      contentId: "cnt_food",
      note: "unsave",
      createdAt: "2026-12-12T09:12:00.000Z",
    });
    expect(explicitUnsave.savedContentIds).toEqual([]);
  });
});
