import type {
  ContentAnalysis,
  Outcome,
  OutcomeBuilder,
  OutcomeItem,
  OutcomeSection,
  OutcomeTask,
  Project,
  RankedContent,
  SocialContent,
} from "../contracts";
import { discoveryScope } from "../discovery/planner";
import { slugify } from "../intent/domains";
import { extractReactionProfile } from "../ranking/reactions";

type EvidenceUnit = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  supportingContentIds: string[];
  claims: string[];
  score: number;
};

type SectionBlueprint = {
  id: string;
  title: string;
  matchTags: string[];
};

type OutcomeFormat = NonNullable<Outcome["format"]>;

function outcomeFormat(project: Project): OutcomeFormat {
  const { domain, outcomeType } = project.intent;
  if (outcomeType === "mood_board" && domain === "fashion") return "lookbook";
  if (outcomeType === "experience_plan") return "experience_collection";
  return outcomeType;
}

function dedupeIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function buildOutcomeTitle(project: Project): string {
  const goal = project.intent.goal;
  const type = project.intent.outcomeType;
  if (project.title && project.title.trim().length > 0) {
    return project.title.trim();
  }
  switch (type) {
    case "itinerary":
      return `${goal} — Itinerary`;
    case "mood_board":
      return `${goal} — ${outcomeFormat(project) === "lookbook" ? "Lookbook" : "Mood Board"}`;
    case "experience_plan":
      return `${goal} — Experience Plan`;
    case "learning_journey":
      return `${goal} — Learning Journey`;
    case "comparison_board":
      return `${goal} — Comparison Board`;
    case "opportunity_board":
      return `${goal} — Opportunity Board`;
    case "action_plan":
      return `${goal} — Action Plan`;
  }
}

function getSectionBlueprints(project: Project, format: OutcomeFormat): SectionBlueprint[] {
  switch (format) {
    case "itinerary": {
      const rawDays = project.intent.constraints.durationDays ?? project.preferences.durationDays;
      const requestedDays =
        typeof rawDays === "number" && Number.isFinite(rawDays)
          ? Math.max(1, Math.min(30, Math.round(rawDays)))
          : 3;
      const individualDays = Math.min(14, requestedDays);

      const dayThemes = [
        { suffix: "Arrival, Neighborhoods & Stays", tags: ["stay", "hotel", "villa", "area", "neighborhood", "ubud", "canggu"] },
        { suffix: "Food, Cafes & Local Culture", tags: ["food", "cafe", "restaurant", "coffee", "culture", "market", "temple"] },
        { suffix: "Beaches, Sunset & Nightlife", tags: ["beach", "nightlife", "club", "sunset", "bar", "rooftop", "nature"] },
        { suffix: "Hidden Gems & Slow Exploration", tags: ["hidden", "wellness", "spa", "waterfall", "local", "boutique"] },
        { suffix: "Signature Highlights & Farewell", tags: ["highlight", "dinner", "view", "itinerary", "experience"] },
        { suffix: "Day Trip & Scenic Detour", tags: ["day", "trip", "island", "nature", "adventure"] },
        { suffix: "Wrap-up & Final Favorites", tags: ["wrap", "shopping", "souvenir", "brunch"] },
      ];

      const sections: SectionBlueprint[] = [];
      for (let i = 0; i < individualDays; i++) {
        const theme = dayThemes[i % dayThemes.length];
        sections.push({
          id: `day-${i + 1}`,
          title: `Day ${i + 1} — ${theme.suffix}`,
          matchTags: theme.tags,
        });
      }
      if (requestedDays > individualDays) {
        sections.push({
          id: `days-${individualDays + 1}-${requestedDays}`,
          title: `Days ${individualDays + 1}–${requestedDays} — Extended Exploration`,
          matchTags: ["day", "trip", "hidden", "local", "experience"],
        });
      }
      sections.push({
        id: "practical-notes",
        title: "Practical Notes & Alternatives",
        matchTags: ["tip", "tips", "mistake", "honest", "warning", "alternative", "crowd", "traffic", "budget"],
      });
      return sections;
    }

    case "lookbook":
      return [
        { id: "silhouettes", title: "Core Silhouettes & Proportions", matchTags: ["silhouette", "outfit", "fit", "proportion", "minimalist", "streetwear"] },
        { id: "key-pieces", title: "Capsule Pieces & Staples", matchTags: ["capsule", "staple", "coat", "jacket", "trousers", "shoes", "essentials"] },
        { id: "styling-details", title: "Layering, Fabrics & Styling", matchTags: ["layering", "fabric", "texture", "accessories", "styling"] },
        { id: "value-alternatives", title: "Quality Notes & Alternatives", matchTags: ["budget", "worth", "review", "dupe", "thrift", "vintage"] },
      ];

    case "mood_board":
      return [
        { id: "aesthetic-palette", title: "Signature Aesthetic & Palette", matchTags: ["japandi", "minimalist", "scandi", "aesthetic", "palette", "transformation", "makeover", "tour"] },
        { id: "furniture-materials", title: "Key Pieces & Natural Materials", matchTags: ["furniture", "wood", "oak", "linen", "sofa", "rug", "material", "ceramic"] },
        { id: "lighting-atmosphere", title: "Lighting & Atmosphere", matchTags: ["lighting", "lamp", "warm", "ambient", "lantern", "cozy"] },
        { id: "storage-budget", title: "Storage Hacks & Budget Alternatives", matchTags: ["storage", "small", "compact", "budget", "diy", "ikea", "renter"] },
      ];

    case "experience_collection":
      return [
        { id: "setting-mood", title: "Setting the Mood", matchTags: ["mood", "vibe", "sunset", "rooftop", "candle", "setup", "romantic", "concept"] },
        { id: "main-experience", title: "Main Activity & Shared Moment", matchTags: ["activity", "pottery", "jazz", "live", "creative", "interactive", "unique", "playful"] },
        ...(!discoveryScope(project).avoidDining
          ? [{ id: "dining-drinks", title: "Dining, Cocktails & Dessert", matchTags: ["dinner", "food", "cocktail", "speakeasy", "wine", "dessert", "bar", "recipe"] }]
          : []),
        { id: "backup-touches", title: "Thoughtful Touches & Backups", matchTags: ["tip", "reservation", "backup", "alternative", "surprise", "pacing"] },
      ];

    case "learning_journey":
      return [
        { id: "foundations", title: "Stage 1 — Foundations & Essentials", matchTags: ["basics", "foundation", "beginner", "starter", "gear", "pantry", "setup"] },
        { id: "core-techniques", title: "Stage 2 — Core Techniques", matchTags: ["technique", "method", "how", "sauce", "knife", "practice", "skill"] },
        { id: "practice-projects", title: "Stage 3 — First Projects & Dishes", matchTags: ["recipe", "project", "dish", "easy", "step", "build"] },
        { id: "pitfalls-upgrades", title: "Common Pitfalls & Pro Upgrades", matchTags: ["mistake", "mistakes", "pitfall", "tip", "pro", "honest", "progress"] },
      ];

    case "comparison_board":
      return [
        { id: "top-contenders", title: "Top Contenders", matchTags: ["comparison", "best", "top", "test", "review", "head"] },
        { id: "tradeoffs", title: "Key Trade-offs & Owner Regrets", matchTags: ["regret", "drawback", "honest", "long", "term", "con", "issue"] },
        { id: "best-value", title: "Best Value & Alternatives", matchTags: ["budget", "value", "alternative", "cheap", "worth"] },
        { id: "decision-checklist", title: "Before You Buy Checklist", matchTags: ["buy", "tip", "check", "sizing", "durability", "use"] },
      ];

    case "opportunity_board":
      return [
        { id: "pain-points", title: "Observed Consumer Pain Points", matchTags: ["problem", "pain", "annoying", "complaint", "wish", "frustration"] },
        { id: "opportunity-angles", title: "Promising Opportunity Angles", matchTags: ["opportunity", "niche", "business", "startup", "idea", "product"] },
        { id: "operator-signals", title: "Operator Economics & Signals", matchTags: ["margin", "revenue", "founder", "small", "growth", "traction"] },
        { id: "validation-steps", title: "Risks & Next Validation Steps", matchTags: ["mistake", "risk", "honest", "bottleneck", "validate"] },
      ];

    case "action_plan":
    default:
      return [
        { id: "core-direction", title: "Core Direction", matchTags: ["guide", "overview", "start", "walkthrough"] },
        { id: "key-recommendations", title: "Evidence-Backed Recommendations", matchTags: ["tip", "best", "experience", "result"] },
        { id: "watchouts-alternatives", title: "Watchouts & Alternatives", matchTags: ["mistake", "honest", "alternative", "drawback"] },
      ];
  }
}

function buildEvidenceUnits(project: Project, ranking: RankedContent[]): EvidenceUnit[] {
  const profile = extractReactionProfile(project.reactions, project.discovery);
  const contentById = new Map<string, SocialContent>(
    project.discovery.content.map((c) => [c.id, c]),
  );
  const analysisById = new Map<string, ContentAnalysis>(
    project.discovery.analyses.map((a) => [a.contentId, a]),
  );
  const scoreById = new Map<string, number>(ranking.map((r) => [r.contentId, r.score]));
  const savedSet = new Set(project.savedContentIds);

  const isEligible = (contentId: string): boolean =>
    contentById.has(contentId) && !profile.rejectedContentIds.has(contentId);

  const units: EvidenceUnit[] = [];
  const usedContentIds = new Set<string>();

  // 1. Prefer grounded clusters with real supporting content
  for (const cluster of project.discovery.clusters) {
    const validIds = cluster.supportingContentIds.filter(isEligible);
    if (validIds.length === 0) continue;

    const tags = new Set<string>();
    const claims: string[] = [];
    let bestScore = 0;

    for (const id of validIds) {
      usedContentIds.add(id);
      const analysis = analysisById.get(id);
      if (analysis) {
        for (const tag of analysis.tags) tags.add(tag.toLowerCase());
        for (const claim of analysis.claims) claims.push(claim.text);
      }
      const rankScore = scoreById.get(id) ?? 0.5;
      const userBoost = (savedSet.has(id) ? 0.35 : 0) + (profile.lovedContentIds.has(id) ? 0.25 : 0);
      bestScore = Math.max(bestScore, rankScore + userBoost);
    }

    const entityNames = cluster.entities.map((e) => e.name).slice(0, 3);
    const description =
      claims[0] ??
      (entityNames.length > 0
        ? `Supported by ${validIds.length} creator source${validIds.length === 1 ? "" : "s"} covering ${entityNames.join(", ")}.`
        : `Supported by ${validIds.length} creator source${validIds.length === 1 ? "" : "s"}.`);

    units.push({
      id: `unit-cluster-${slugify(cluster.id)}`,
      title: cluster.label,
      description,
      tags: Array.from(tags),
      supportingContentIds: dedupeIds(validIds),
      claims: claims.slice(0, 3),
      score: bestScore,
    });
  }

  // 2. Include remaining ranked/saved content not covered by clusters
  const orderedIds = dedupeIds([
    ...project.savedContentIds,
    ...ranking.map((r) => r.contentId),
    ...project.discovery.content.map((c) => c.id),
  ]).filter((id) => isEligible(id) && !usedContentIds.has(id));

  for (const id of orderedIds) {
    const content = contentById.get(id)!;
    const analysis = analysisById.get(id);
    const title =
      analysis?.entities[0]?.name ??
      (analysis?.tags.length ? analysis.tags.slice(0, 2).map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(" · ") : null) ??
      `@${content.creator.handle} on ${content.platform}`;

    const description =
      analysis?.claims[0]?.text ??
      analysis?.reason ??
      content.captionExcerpt?.slice(0, 140) ??
      `Creator insight from @${content.creator.handle} (${content.platform}).`;

    const rankScore = scoreById.get(id) ?? 0.5;
    const userBoost = (savedSet.has(id) ? 0.35 : 0) + (profile.lovedContentIds.has(id) ? 0.25 : 0);

    units.push({
      id: `unit-content-${slugify(id)}`,
      title,
      description,
      tags: (analysis?.tags ?? []).map((t) => t.toLowerCase()),
      supportingContentIds: [id],
      claims: (analysis?.claims ?? []).map((c) => c.text).slice(0, 2),
      score: rankScore + userBoost,
    });
  }

  return units.sort((a, b) => b.score - a.score);
}

function buildTasksForUnit(unit: EvidenceUnit, format: OutcomeFormat): OutcomeTask[] {
  const tasks: OutcomeTask[] = [];
  const primaryAction =
    format === "itinerary"
      ? `Review creator details & pin timing for ${unit.title}`
      : format === "lookbook"
        ? `Try the outfit proportions or styling from ${unit.title}`
      : format === "mood_board"
        ? `Save visual references & dimensions for ${unit.title}`
        : format === "experience_collection"
          ? `Check availability & logistics for ${unit.title}`
          : format === "learning_journey"
            ? `Practice the core technique from ${unit.title}`
            : format === "comparison_board"
              ? `Compare specs & owner trade-offs for ${unit.title}`
              : format === "opportunity_board"
                ? `Validate customer demand around ${unit.title}`
                : `Take next action on ${unit.title}`;

  tasks.push({
    id: `task-${slugify(unit.id)}-1`,
    title: primaryAction,
    description: unit.claims[0],
    completed: false,
    supportingContentIds: [...unit.supportingContentIds],
  });

  if (unit.claims.length > 1) {
    tasks.push({
      id: `task-${slugify(unit.id)}-2`,
      title: `Verify creator note: ${unit.claims[1].slice(0, 80)}`,
      completed: false,
      supportingContentIds: [...unit.supportingContentIds],
    });
  }

  return tasks;
}

function matchUnitToSection(unit: EvidenceUnit, blueprints: SectionBlueprint[], sectionCounts: number[]): number {
  const haystack = `${unit.title} ${unit.description} ${unit.tags.join(" ")}`.toLowerCase();
  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < blueprints.length; i++) {
    let matches = 0;
    for (const tag of blueprints[i].matchTags) {
      if (haystack.includes(tag)) matches += 1;
    }
    // Slight balance penalty so sections don't all pile into index 0
    const balanced = matches - sectionCounts[i] * 0.25;
    if (matches > 0 && balanced > bestScore) {
      bestScore = balanced;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0) return bestIdx;

  // Fallback: place in the least-populated non-last section (or least-populated overall)
  let minIdx = 0;
  for (let i = 1; i < sectionCounts.length; i++) {
    if (sectionCounts[i] < sectionCounts[minIdx]) {
      minIdx = i;
    }
  }
  return minIdx;
}

export const buildOutcome: OutcomeBuilder = (project, ranking) => {
  const outcomeType = project.intent.outcomeType;
  const format = outcomeFormat(project);
  const blueprints = getSectionBlueprints(project, format);
  const units = buildEvidenceUnits(project, ranking);

  const itemsBySection: OutcomeItem[][] = blueprints.map(() => []);
  const sectionCounts = blueprints.map(() => 0);

  for (const unit of units) {
    const sectionIdx = matchUnitToSection(unit, blueprints, sectionCounts);
    const item: OutcomeItem = {
      id: `item-${slugify(unit.id)}`,
      title: unit.title,
      description: unit.description,
      supportingContentIds: [...unit.supportingContentIds],
      tasks: buildTasksForUnit(unit, format),
    };
    itemsBySection[sectionIdx].push(item);
    sectionCounts[sectionIdx] += 1;
  }

  const sections: OutcomeSection[] = blueprints.map((bp, idx) => {
    const items = itemsBySection[idx];
    const supportingContentIds = dedupeIds(items.flatMap((item) => item.supportingContentIds));
    return {
      id: bp.id,
      title: bp.title,
      supportingContentIds,
      items,
    };
  });

  return {
    id: project.outcome?.id ?? `outcome-${slugify(project.id)}`,
    type: outcomeType,
    format,
    title: buildOutcomeTitle(project),
    sections,
  };
};
