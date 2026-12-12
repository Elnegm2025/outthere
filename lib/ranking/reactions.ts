import type {
  ContentAnalysis,
  DiscoveryResult,
  DiscoveryTask,
  Project,
  Reaction,
  ReactionHandler,
  SocialContent,
} from "../contracts";
import { slugify, tokenizeMeaningful } from "../intent/domains";

export function alternativeTaskId(source: string): string {
  return `followup-alt-${slugify(source)}`;
}

export type ReactionProfile = {
  tagWeights: Map<string, number>;
  entityWeights: Map<string, number>;
  clusterWeights: Map<string, number>;
  creatorWeights: Map<string, number>;
  contentDirectWeights: Map<string, number>;
  rejectedContentIds: Set<string>;
  savedContentIds: Set<string>;
  lovedContentIds: Set<string>;
  alternativeSeedIds: Set<string>;
  realityCheckEntityIds: Set<string>;
  refinementTerms: string[];
};

function addWeight(map: Map<string, number>, key: string, delta: number): void {
  const normalized = key.toLowerCase().trim();
  if (!normalized) return;
  map.set(normalized, (map.get(normalized) ?? 0) + delta);
}

function getContentContext(
  discovery: DiscoveryResult,
  contentId?: string,
): { content?: SocialContent; analysis?: ContentAnalysis; clusterIds: string[] } {
  if (!contentId) return { clusterIds: [] };
  const content = discovery.content.find((item) => item.id === contentId);
  const analysis = discovery.analyses.find((item) => item.contentId === contentId);
  const clusterIds = discovery.clusters
    .filter((cluster) => cluster.supportingContentIds.includes(contentId))
    .map((cluster) => cluster.id);
  return { content, analysis, clusterIds };
}

export function extractReactionProfile(
  reactions: Reaction[],
  discovery: DiscoveryResult,
): ReactionProfile {
  const profile: ReactionProfile = {
    tagWeights: new Map(),
    entityWeights: new Map(),
    clusterWeights: new Map(),
    creatorWeights: new Map(),
    contentDirectWeights: new Map(),
    rejectedContentIds: new Set(),
    savedContentIds: new Set(),
    lovedContentIds: new Set(),
    alternativeSeedIds: new Set(),
    realityCheckEntityIds: new Set(),
    refinementTerms: [],
  };

  for (const reaction of reactions) {
    const { content, analysis, clusterIds } = getContentContext(discovery, reaction.contentId);
    const tags = analysis?.tags ?? [];
    const entities = analysis?.entities ?? [];

    switch (reaction.type) {
      case "love": {
        if (reaction.contentId) {
          profile.lovedContentIds.add(reaction.contentId);
          addWeight(profile.contentDirectWeights, reaction.contentId, 0.55);
        }
        for (const tag of tags) addWeight(profile.tagWeights, tag, 1.0);
        for (const entity of entities) addWeight(profile.entityWeights, entity.id, 0.9);
        for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, 0.8);
        if (content) addWeight(profile.creatorWeights, content.creator.handle, 0.45);
        break;
      }
      case "save": {
        const isExplicitUnsave = reaction.note?.trim().toLowerCase() === "unsave";
        const isCurrentlySaved = reaction.contentId
          ? profile.savedContentIds.has(reaction.contentId)
          : false;
        const shouldUnsave = isExplicitUnsave || isCurrentlySaved;

        if (shouldUnsave) {
          if (reaction.contentId && isCurrentlySaved) {
            profile.savedContentIds.delete(reaction.contentId);
            addWeight(profile.contentDirectWeights, reaction.contentId, -0.45);
            for (const tag of tags) addWeight(profile.tagWeights, tag, -0.75);
            for (const entity of entities) addWeight(profile.entityWeights, entity.id, -0.7);
            for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, -0.6);
          }
        } else {
          if (reaction.contentId) {
            profile.savedContentIds.add(reaction.contentId);
            addWeight(profile.contentDirectWeights, reaction.contentId, 0.45);
          }
          for (const tag of tags) addWeight(profile.tagWeights, tag, 0.75);
          for (const entity of entities) addWeight(profile.entityWeights, entity.id, 0.7);
          for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, 0.6);
        }
        break;
      }
      case "more_like_this": {
        if (reaction.contentId) {
          addWeight(profile.contentDirectWeights, reaction.contentId, 0.35);
        }
        for (const tag of tags) addWeight(profile.tagWeights, tag, 1.3);
        for (const entity of entities) addWeight(profile.entityWeights, entity.id, 1.1);
        for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, 1.15);
        if (content) addWeight(profile.creatorWeights, content.creator.handle, 0.3);
        break;
      }
      case "not_my_vibe": {
        if (reaction.contentId) {
          profile.rejectedContentIds.add(reaction.contentId);
          addWeight(profile.contentDirectWeights, reaction.contentId, -1.6);
        }
        for (const tag of tags) addWeight(profile.tagWeights, tag, -0.75);
        for (const entity of entities) addWeight(profile.entityWeights, entity.id, -0.8);
        for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, -0.65);
        if (content) addWeight(profile.creatorWeights, content.creator.handle, -0.5);
        break;
      }
      case "alternatives": {
        if (reaction.contentId) {
          profile.alternativeSeedIds.add(reaction.contentId);
          addWeight(profile.contentDirectWeights, reaction.contentId, -0.6);
        }
        for (const entity of entities) addWeight(profile.entityWeights, entity.id, -0.55);
        for (const clusterId of clusterIds) addWeight(profile.clusterWeights, clusterId, -0.4);
        break;
      }
      case "reality_check": {
        for (const entity of entities) {
          profile.realityCheckEntityIds.add(entity.id.toLowerCase());
        }
        break;
      }
      case "refine": {
        if (reaction.note) {
          profile.refinementTerms.push(...tokenizeMeaningful(reaction.note));
        }
        break;
      }
    }
  }

  return profile;
}

function summarizeItemTopic(
  project: Project,
  content?: SocialContent,
  analysis?: ContentAnalysis,
): string {
  if (analysis && analysis.entities.length > 0) {
    return analysis.entities[0].name;
  }
  if (analysis && analysis.tags.length > 0) {
    return analysis.tags.slice(0, 2).join(" ");
  }
  if (content?.captionExcerpt) {
    const tokens = tokenizeMeaningful(content.captionExcerpt).slice(0, 3);
    if (tokens.length > 0) return tokens.join(" ");
  }
  return project.intent.goal.split(/\s+/).slice(0, 3).join(" ");
}

export function buildFollowUpTasks(project: Project, reaction: Reaction): DiscoveryTask[] {
  const { content, analysis } = getContentContext(project.discovery, reaction.contentId);
  const topic = summarizeItemTopic(project, content, analysis);
  const values = { ...project.intent.constraints, ...project.intent.preferences, ...project.preferences };
  const domainHint =
    typeof values.destination === "string"
      ? values.destination
      : typeof values.city === "string"
        ? values.city
        : typeof values.room === "string"
          ? values.room.replace(/_/g, " ")
        : "";
  const suffix = domainHint ? ` ${domainHint.toLowerCase()}` : "";

  if (reaction.type === "more_like_this") {
    const topTags = (analysis?.tags ?? []).slice(0, 2).join(" ");
    const querySeed = (topTags || topic).toLowerCase();
    return [
      {
        id: `followup-more-${slugify(reaction.contentId ?? topic)}`,
        label: `More like ${topic}`,
        objective: `Find additional real creator videos matching the style and qualities of ${topic}.`,
        queries: [
          { strategy: "caption", text: `${querySeed}${suffix}`.trim() },
          {
            strategy: "visual",
            text: `similar aesthetic and atmosphere to ${querySeed} ${project.intent.domain.replace(/_/g, " ")}`,
          },
        ],
      },
    ];
  }

  if (reaction.type === "alternatives") {
    const topicLower = topic.toLowerCase();
    return [
      {
        id: alternativeTaskId(reaction.contentId ?? topic),
        label: `Alternatives to ${topic}`,
        objective: `Surface contrasting approaches, quieter or better-value alternatives to ${topic}.`,
        queries: [
          { strategy: "caption", text: `${topicLower} alternative${suffix}`.trim() },
          { strategy: "caption", text: `better than ${topicLower}`.trim() },
          {
            strategy: "visual",
            text: `distinct alternative option to ${topicLower}${suffix}`,
          },
        ],
      },
    ];
  }

  if (reaction.type === "reality_check") {
    const topicLower = topic.toLowerCase();
    return [
      {
        id: `followup-reality-${slugify(reaction.contentId ?? topic)}`,
        label: `Second opinions on ${topic}`,
        objective: `Gather independent creator experiences and practical drawbacks for ${topic}.`,
        queries: [
          { strategy: "caption", text: `${topicLower} honest review` },
          { strategy: "caption", text: `${topicLower} worth it` },
        ],
      },
    ];
  }

  if (reaction.type === "refine" && reaction.note && reaction.note.trim().length > 0) {
    const noteClean = reaction.note.trim();
    const noteTokens = tokenizeMeaningful(noteClean).slice(0, 3).join(" ");
    return [
      {
        id: `followup-refine-${slugify(noteClean)}`,
        label: `Refined focus: ${noteClean.slice(0, 48)}`,
        objective: `Steer discovery toward "${noteClean}" within ${project.intent.goal}.`,
        queries: [
          { strategy: "caption", text: `${noteTokens || noteClean.toLowerCase()}${suffix}`.trim() },
          { strategy: "visual", text: `${noteClean} ${project.intent.goal}` },
        ],
      },
    ];
  }

  return [];
}

function mergeStringList(existing: unknown, additions: string[], removals: string[] = []): string[] {
  const base = Array.isArray(existing)
    ? existing.filter((v): v is string => typeof v === "string")
    : [];
  const removalSet = new Set(removals.map((r) => r.toLowerCase()));
  const next = new Set<string>();
  for (const item of base) {
    if (!removalSet.has(item.toLowerCase())) next.add(item);
  }
  for (const item of additions) {
    if (item.trim() && !removalSet.has(item.toLowerCase())) next.add(item.trim());
  }
  return Array.from(next);
}

export const applyReaction: ReactionHandler = (project, reaction) => {
  const now = reaction.createdAt || new Date().toISOString();
  const normalizedReaction: Reaction = { ...reaction, createdAt: now };

  const existingIndex = project.reactions.findIndex((r) => r.id === normalizedReaction.id);
  const reactions =
    existingIndex >= 0
      ? project.reactions.map((r, idx) => (idx === existingIndex ? normalizedReaction : r))
      : [...project.reactions, normalizedReaction];

  let savedContentIds = [...project.savedContentIds];
  if (normalizedReaction.type === "save" && normalizedReaction.contentId) {
    const isExplicitUnsave = normalizedReaction.note?.trim().toLowerCase() === "unsave";
    const alreadySaved = savedContentIds.includes(normalizedReaction.contentId);
    if (isExplicitUnsave || alreadySaved) {
      savedContentIds = savedContentIds.filter((id) => id !== normalizedReaction.contentId);
    } else {
      savedContentIds.push(normalizedReaction.contentId);
    }
  } else if (normalizedReaction.type === "not_my_vibe" && normalizedReaction.contentId) {
    savedContentIds = savedContentIds.filter((id) => id !== normalizedReaction.contentId);
  }

  const followUpTasks = buildFollowUpTasks(project, normalizedReaction);
  const existingTaskIds = new Set(project.intent.discoveryTasks.map((task) => task.id));
  const mergedTasks = [
    ...project.intent.discoveryTasks,
    ...followUpTasks.filter((task) => !existingTaskIds.has(task.id)),
  ];

  const { analysis } = getContentContext(project.discovery, normalizedReaction.contentId);
  const tags = analysis?.tags ?? [];
  const preferences = { ...project.preferences };

  if ((normalizedReaction.type === "love" || normalizedReaction.type === "more_like_this") && tags.length > 0) {
    preferences.likedTags = mergeStringList(preferences.likedTags, tags);
    if (Array.isArray(preferences.avoidedTags)) {
      preferences.avoidedTags = mergeStringList(preferences.avoidedTags, [], tags);
    }
  } else if (normalizedReaction.type === "not_my_vibe" && tags.length > 0) {
    preferences.avoidedTags = mergeStringList(preferences.avoidedTags, tags);
    if (Array.isArray(preferences.likedTags)) {
      preferences.likedTags = mergeStringList(preferences.likedTags, [], tags);
    }
  }

  const nextContext =
    normalizedReaction.type === "refine" && normalizedReaction.note?.trim()
      ? `${project.intent.context ?? project.intent.goal} · refined: ${normalizedReaction.note.trim()}`
      : project.intent.context;

  return {
    ...project,
    intent: {
      ...project.intent,
      context: nextContext,
      discoveryTasks: mergedTasks,
    },
    preferences,
    reactions,
    savedContentIds,
    updatedAt: now,
  };
};
