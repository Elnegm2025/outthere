import type {
  ContentAnalysis,
  DiscoverRequest,
  DiscoveryResult,
  RankedContent,
  Ranker,
  RankingSignal,
  Reaction,
  SocialContent,
} from "../contracts";
import { tokenizeMeaningful } from "../intent/domains";
import { extractReactionProfile, type ReactionProfile } from "./reactions";

export type AdaptationTrace = {
  reactionCount: number;
  boostedThemes: string[];
  deprioritizedThemes: string[];
  excludedContentIds: string[];
  refinementTerms: string[];
  summary: string[];
};

type CandidateBase = {
  content: SocialContent;
  analysis?: ContentAnalysis;
  clusterIds: string[];
  tokens: Set<string>;
  intentSignal: RankingSignal;
  preferenceSignal: RankingSignal;
  relevanceSignal: RankingSignal;
  reactionSignal: RankingSignal;
  evidenceSignal: RankingSignal;
  baseScore: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function collectContentTokens(content: SocialContent, analysis?: ContentAnalysis): Set<string> {
  const parts: string[] = [];
  if (content.captionExcerpt) parts.push(content.captionExcerpt);
  if (content.transcriptExcerpt) parts.push(content.transcriptExcerpt);
  if (content.ocrExcerpt) parts.push(content.ocrExcerpt);
  if (analysis) {
    parts.push(...analysis.tags);
    for (const claim of analysis.claims) {
      for (const evidence of claim.evidence) {
        if (evidence.kind === "creator_statement" || (evidence.kind === "observed" && evidence.source === "ocr")) parts.push(evidence.text);
      }
    }
  }
  return new Set(tokenizeMeaningful(parts.join(" ")));
}

function collectPreferenceTerms(request: DiscoverRequest): {
  positiveTerms: string[];
  avoidedTerms: string[];
} {
  const positiveTerms: string[] = [];
  const avoidedTerms: string[] = [];

  const allValues = {
    ...request.intent.constraints,
    ...request.intent.preferences,
    ...request.preferences,
  };

  for (const [key, value] of Object.entries(allValues)) {
    if (key === "avoidedTags") {
      if (Array.isArray(value)) {
        for (const v of value) avoidedTerms.push(...tokenizeMeaningful(v));
      }
      continue;
    }
    if (typeof value === "string") {
      positiveTerms.push(...tokenizeMeaningful(value.replace(/_/g, " ")));
    } else if (Array.isArray(value)) {
      for (const item of value) {
        positiveTerms.push(...tokenizeMeaningful(item.replace(/_/g, " ")));
      }
    } else if (typeof value === "boolean" && value) {
      positiveTerms.push(...tokenizeMeaningful(key.replace(/([A-Z])/g, " $1")));
    }
  }

  return {
    positiveTerms: Array.from(new Set(positiveTerms)),
    avoidedTerms: Array.from(new Set(avoidedTerms)),
  };
}

function scoreIntentSignal(
  request: DiscoverRequest,
  tokens: Set<string>,
): RankingSignal {
  const intentTerms = new Set<string>([
    ...tokenizeMeaningful(request.intent.goal),
    ...tokenizeMeaningful(request.intent.domain.replace(/_/g, " ")),
    ...request.intent.discoveryTasks.flatMap((t) => [
      ...tokenizeMeaningful(t.label),
      ...t.queries.flatMap((q) => tokenizeMeaningful(q.text)),
    ]),
  ]);

  if (intentTerms.size === 0) {
    return { kind: "intent", score: 0.5, reason: "General alignment with your stated intention." };
  }

  const matched: string[] = [];
  for (const term of intentTerms) {
    if (tokens.has(term)) matched.push(term);
  }

  const ratio = matched.length / Math.min(intentTerms.size, 8);
  const score = round3(clamp(0.15 + ratio * 0.85, 0, 1));
  const reason =
    matched.length > 0
      ? `Matches your goal around ${matched.slice(0, 3).join(", ")}.`
      : "Broadly related to your discovery plan.";

  return { kind: "intent", score, reason };
}

function scorePreferenceSignal(
  request: DiscoverRequest,
  tokens: Set<string>,
): RankingSignal {
  const { positiveTerms, avoidedTerms } = collectPreferenceTerms(request);
  const matchedPositive = positiveTerms.filter((term) => tokens.has(term));
  const matchedAvoided = avoidedTerms.filter((term) => tokens.has(term));

  if (positiveTerms.length === 0 && avoidedTerms.length === 0) {
    return { kind: "preference", score: 0.5, reason: "No specific preference filters applied yet." };
  }

  const posScore =
    positiveTerms.length > 0
      ? matchedPositive.length / Math.min(positiveTerms.length, 5)
      : 0.5;
  const avoidPenalty = matchedAvoided.length * 0.25;
  const score = round3(clamp(0.25 + posScore * 0.75 - avoidPenalty, 0, 1));

  if (matchedAvoided.length > 0) {
    return {
      kind: "preference",
      score,
      reason: `Contains deprioritized traits (${matchedAvoided.slice(0, 2).join(", ")}).`,
    };
  }
  if (matchedPositive.length > 0) {
    return {
      kind: "preference",
      score,
      reason: `Aligns with your preferences (${matchedPositive.slice(0, 3).join(", ")}).`,
    };
  }
  return { kind: "preference", score, reason: "Neutral match against your selected preferences." };
}

function scoreRelevanceSignal(analysis?: ContentAnalysis): RankingSignal {
  if (!analysis) {
    return {
      kind: "relevance",
      score: 0.45,
      reason: "Pending deeper context analysis; ranked on available metadata.",
    };
  }
  const score = round3(clamp(analysis.relevance, 0, 1));
  return {
    kind: "relevance",
    score,
    reason: analysis.reason || "Contextually relevant to your discovery task.",
  };
}

function scoreReactionSignal(
  content: SocialContent,
  analysis: ContentAnalysis | undefined,
  clusterIds: string[],
  tokens: Set<string>,
  profile: ReactionProfile,
  hasReactions: boolean,
): RankingSignal {
  if (!hasReactions) {
    return { kind: "reaction", score: 0.5, reason: "No prior reactions yet." };
  }

  let delta = 0;
  const positiveReasons: string[] = [];
  const negativeReasons: string[] = [];

  const direct = profile.contentDirectWeights.get(content.id.toLowerCase()) ?? 0;
  delta += direct;
  if (profile.rejectedContentIds.has(content.id)) {
    negativeReasons.push("marked not your vibe");
  } else if (profile.lovedContentIds.has(content.id)) {
    positiveReasons.push("loved by you");
  } else if (profile.savedContentIds.has(content.id)) {
    positiveReasons.push("saved to your project");
  }

  const matchedBoostTags: string[] = [];
  const matchedDemoteTags: string[] = [];
  for (const tag of analysis?.tags ?? []) {
    const w = profile.tagWeights.get(tag.toLowerCase()) ?? 0;
    if (w > 0) {
      delta += w * 0.28;
      matchedBoostTags.push(tag);
    } else if (w < 0) {
      delta += w * 0.28;
      matchedDemoteTags.push(tag);
    }
  }

  for (const entity of analysis?.entities ?? []) {
    const w = profile.entityWeights.get(entity.id.toLowerCase()) ?? 0;
    delta += w * 0.25;
    if (profile.realityCheckEntityIds.has(entity.id.toLowerCase())) {
      delta += 0.25;
      positiveReasons.push(`adds another perspective on ${entity.name}`);
    }
  }

  for (const clusterId of clusterIds) {
    const w = profile.clusterWeights.get(clusterId.toLowerCase()) ?? 0;
    delta += w * 0.2;
  }

  const creatorWeight = profile.creatorWeights.get(content.creator.handle.toLowerCase()) ?? 0;
  delta += creatorWeight * 0.15;

  // Boost alternatives from distinct clusters/entities when the user asked for alternatives
  if (
    profile.alternativeSeedIds.size > 0 &&
    !profile.alternativeSeedIds.has(content.id) &&
    !profile.rejectedContentIds.has(content.id)
  ) {
    const sharesAlternativeSeedEntity = (analysis?.entities ?? []).some(
      (e) => (profile.entityWeights.get(e.id.toLowerCase()) ?? 0) < 0,
    );
    if (!sharesAlternativeSeedEntity) {
      delta += 0.25;
      positiveReasons.push("offers a fresh alternative angle");
    }
  }

  // Refinement terms from refine reactions
  const matchedRefinements = profile.refinementTerms.filter((term) => tokens.has(term));
  if (matchedRefinements.length > 0) {
    delta += Math.min(0.45, matchedRefinements.length * 0.18);
    positiveReasons.push(`matches refinement (${matchedRefinements.slice(0, 2).join(", ")})`);
  }

  if (matchedBoostTags.length > 0) {
    positiveReasons.push(`matches liked themes (${matchedBoostTags.slice(0, 2).join(", ")})`);
  }
  if (matchedDemoteTags.length > 0) {
    negativeReasons.push(`shares avoided themes (${matchedDemoteTags.slice(0, 2).join(", ")})`);
  }

  const score = round3(clamp(0.5 + delta * 0.4, 0, 1));
  const reason =
    negativeReasons.length > 0
      ? `Deprioritized: ${negativeReasons.slice(0, 2).join("; ")}.`
      : positiveReasons.length > 0
        ? `Boosted: ${positiveReasons.slice(0, 2).join("; ")}.`
        : "Neutral against your reaction history.";

  return { kind: "reaction", score, reason };
}

/**
 * Evidence richness is strictly based on observable content signals (captions,
 * transcripts, OCR, frames, verified claims) — NEVER on viewsCount.
 */
function scoreEvidenceSignal(content: SocialContent, analysis?: ContentAnalysis): RankingSignal {
  let score = 0.15;
  const sources: string[] = [];

  if (content.captionExcerpt && content.captionExcerpt.trim().length > 0) {
    score += 0.15;
    sources.push("caption");
  }
  if (content.transcriptExcerpt && content.transcriptExcerpt.trim().length > 0) {
    score += 0.25;
    sources.push("transcript");
  }
  if (content.ocrExcerpt && content.ocrExcerpt.trim().length > 0) {
    score += 0.15;
    sources.push("on-screen text");
  }
  if (content.frames.length > 0) {
    score += Math.min(0.15, content.frames.length * 0.05);
    sources.push(`${content.frames.length} frame${content.frames.length === 1 ? "" : "s"}`);
  }

  const groundedClaims = (analysis?.claims ?? []).filter((claim) =>
    claim.evidence.some((e) => e.kind === "observed" || e.kind === "creator_statement" || e.kind === "verified_fact"),
  );
  if (groundedClaims.length > 0) {
    score += Math.min(0.2, groundedClaims.length * 0.08);
    sources.push(`${groundedClaims.length} grounded claim${groundedClaims.length === 1 ? "" : "s"}`);
  }

  const clamped = round3(clamp(score, 0, 1));
  const reason =
    sources.length > 0
      ? `Backed by real ${sources.slice(0, 3).join(", ")}.`
      : "Limited extracted evidence available.";

  return { kind: "evidence", score: clamped, reason };
}

const SIGNAL_WEIGHTS = {
  intent: 0.24,
  preference: 0.16,
  relevance: 0.22,
  reaction: 0.2,
  evidence: 0.08,
  diversity: 0.05,
  novelty: 0.05,
} as const;

export const rankContent: Ranker = (request, discovery) => {
  if (discovery.content.length === 0) return [];

  const reactions = request.reactions ?? [];
  const hasReactions = reactions.length > 0;
  const profile = extractReactionProfile(reactions, discovery);

  const analysisById = new Map(discovery.analyses.map((a) => [a.contentId, a]));

  const remaining: CandidateBase[] = discovery.content.map((content) => {
    const analysis = analysisById.get(content.id);
    const clusterIds = discovery.clusters
      .filter((c) => c.supportingContentIds.includes(content.id))
      .map((c) => c.id);
    const tokens = collectContentTokens(content, analysis);

    const intentSignal = scoreIntentSignal(request, tokens);
    const preferenceSignal = scorePreferenceSignal(request, tokens);
    const relevanceSignal = scoreRelevanceSignal(analysis);
    const reactionSignal = scoreReactionSignal(
      content,
      analysis,
      clusterIds,
      tokens,
      profile,
      hasReactions,
    );
    const evidenceSignal = scoreEvidenceSignal(content, analysis);

    const baseScore =
      intentSignal.score * SIGNAL_WEIGHTS.intent +
      preferenceSignal.score * SIGNAL_WEIGHTS.preference +
      relevanceSignal.score * SIGNAL_WEIGHTS.relevance +
      reactionSignal.score * SIGNAL_WEIGHTS.reaction +
      evidenceSignal.score * SIGNAL_WEIGHTS.evidence;

    return {
      content,
      analysis,
      clusterIds,
      tokens,
      intentSignal,
      preferenceSignal,
      relevanceSignal,
      reactionSignal,
      evidenceSignal,
      baseScore,
    };
  });

  // Greedy MMR-style selection for diversity (creator/platform/cluster) and novelty (unseen entities/tags)
  const ranked: RankedContent[] = [];
  const seenCreators = new Map<string, number>();
  const seenPlatforms = new Map<string, number>();
  const seenEntities = new Set<string>();
  const seenTags = new Set<string>();

  const pool = [...remaining];

  while (pool.length > 0) {
    let bestIdx = 0;
    let bestTotal = -Infinity;
    let bestDiversity: RankingSignal = { kind: "diversity", score: 1, reason: "" };
    let bestNovelty: RankingSignal = { kind: "novelty", score: 1, reason: "" };

    for (let i = 0; i < pool.length; i++) {
      const candidate = pool[i];
      const creatorKey = candidate.content.creator.handle.toLowerCase();
      const creatorCount = seenCreators.get(creatorKey) ?? 0;
      const platformCount = seenPlatforms.get(candidate.content.platform) ?? 0;

      const diversityScore = round3(
        clamp(1 - creatorCount * 0.45 - Math.max(0, platformCount - 1) * 0.12, 0.1, 1),
      );
      const diversityReason =
        creatorCount === 0
          ? `Adds a distinct creator (@${candidate.content.creator.handle}) on ${candidate.content.platform}.`
          : `Another perspective from @${candidate.content.creator.handle}.`;

      const candidateEntities = (candidate.analysis?.entities ?? []).map((e) => e.id.toLowerCase());
      const candidateTags = (candidate.analysis?.tags ?? []).map((t) => t.toLowerCase());
      const newEntities = candidateEntities.filter((e) => !seenEntities.has(e));
      const newTags = candidateTags.filter((t) => !seenTags.has(t));

      let noveltyScore = 0.65;
      if (candidateEntities.length > 0 || candidateTags.length > 0) {
        const totalFeatures = candidateEntities.length + candidateTags.length;
        const novelFeatures = newEntities.length + newTags.length;
        noveltyScore = round3(clamp(0.25 + (novelFeatures / totalFeatures) * 0.75, 0.2, 1));
      }
      const noveltyReason =
        newEntities.length > 0
          ? `Introduces ${newEntities.length} new concept${newEntities.length === 1 ? "" : "s"} not yet covered.`
          : newTags.length > 0
            ? `Brings fresh angle (${newTags.slice(0, 2).join(", ")}).`
            : "Reinforces themes already surfaced in your feed.";

      // Strongly sink explicitly rejected items to the bottom
      const rejectedPenalty = profile.rejectedContentIds.has(candidate.content.id) ? -0.5 : 0;

      const total =
        candidate.baseScore +
        diversityScore * SIGNAL_WEIGHTS.diversity +
        noveltyScore * SIGNAL_WEIGHTS.novelty +
        rejectedPenalty;

      if (total > bestTotal) {
        bestTotal = total;
        bestIdx = i;
        bestDiversity = { kind: "diversity", score: diversityScore, reason: diversityReason };
        bestNovelty = { kind: "novelty", score: noveltyScore, reason: noveltyReason };
      }
    }

    const chosen = pool.splice(bestIdx, 1)[0];
    const creatorKey = chosen.content.creator.handle.toLowerCase();
    seenCreators.set(creatorKey, (seenCreators.get(creatorKey) ?? 0) + 1);
    seenPlatforms.set(chosen.content.platform, (seenPlatforms.get(chosen.content.platform) ?? 0) + 1);
    for (const e of chosen.analysis?.entities ?? []) seenEntities.add(e.id.toLowerCase());
    for (const t of chosen.analysis?.tags ?? []) seenTags.add(t.toLowerCase());

    const finalScore = round3(clamp(bestTotal, 0, 1));
    ranked.push({
      contentId: chosen.content.id,
      score: finalScore,
      signals: [
        chosen.intentSignal,
        chosen.preferenceSignal,
        chosen.relevanceSignal,
        chosen.reactionSignal,
        chosen.evidenceSignal,
        bestDiversity,
        bestNovelty,
      ],
    });
  }

  return ranked;
};

export function explainRankedContent(ranked: RankedContent): string {
  const sorted = [...ranked.signals]
    .filter((s) => s.reason.trim().length > 0)
    .sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, 2).map((s) => s.reason);
  return top.join(" ");
}

export function buildAdaptationTrace(
  reactions: Reaction[],
  discovery: DiscoveryResult,
  ranking: RankedContent[],
): AdaptationTrace {
  const profile = extractReactionProfile(reactions, discovery);

  const boostedThemes = Array.from(profile.tagWeights.entries())
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);

  const deprioritizedThemes = Array.from(profile.tagWeights.entries())
    .filter(([, weight]) => weight < 0)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 5)
    .map(([tag]) => tag);

  const excludedContentIds = Array.from(profile.rejectedContentIds);
  const refinementTerms = Array.from(new Set(profile.refinementTerms)).slice(0, 5);

  const summary: string[] = [];
  if (boostedThemes.length > 0) {
    summary.push(`Prioritizing more content around ${boostedThemes.slice(0, 3).join(", ")}.`);
  }
  if (deprioritizedThemes.length > 0) {
    summary.push(`Dialing down ${deprioritizedThemes.slice(0, 3).join(", ")} based on your reactions.`);
  }
  if (profile.alternativeSeedIds.size > 0) {
    summary.push("Surfacing contrasting alternatives from different creators and entities.");
  }
  if (refinementTerms.length > 0) {
    summary.push(`Steered toward refinement focus: ${refinementTerms.slice(0, 3).join(", ")}.`);
  }
  if (summary.length === 0 && ranking.length > 0) {
    summary.push("Ranked by intent relevance, selected preferences, evidence richness, and creator diversity.");
  }

  return {
    reactionCount: reactions.length,
    boostedThemes,
    deprioritizedThemes,
    excludedContentIds,
    refinementTerms,
    summary,
  };
}
