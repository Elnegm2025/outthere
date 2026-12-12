import type {
  ApiResponse,
  Cluster,
  ContentAnalysis,
  Outcome,
  OutcomeType,
  Project,
  RankedContent,
  RankingSignal,
  Reaction,
  ReactionType,
  SocialContent,
  SocialPlatform,
} from "../../../lib/contracts";
import { slugify } from "../../../lib/intent/domains";
import { buildOutcome, mergeOutcomePreservingEdits } from "../../../lib/outcome";
import {
  applyReaction,
  buildAdaptationTrace,
  rankContent,
  type AdaptationTrace,
} from "../../../lib/ranking";

type OutcomeRouteData = {
  outcome: Outcome;
  ranking: RankedContent[];
  adaptation: AdaptationTrace;
};

type OutcomeRouteResponse = ApiResponse<OutcomeRouteData>;

const VALID_OUTCOME_TYPES = new Set<OutcomeType>([
  "itinerary",
  "mood_board",
  "experience_plan",
  "learning_journey",
  "comparison_board",
  "opportunity_board",
  "action_plan",
]);

const VALID_PLATFORMS = new Set<SocialPlatform>(["instagram", "tiktok", "youtube"]);

const VALID_REACTION_TYPES = new Set<ReactionType>([
  "love",
  "not_my_vibe",
  "more_like_this",
  "alternatives",
  "reality_check",
  "save",
  "refine",
]);

const VALID_SIGNAL_KINDS = new Set<RankingSignal["kind"]>([
  "intent",
  "preference",
  "relevance",
  "reaction",
  "diversity",
  "evidence",
  "novelty",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isSocialContent(value: unknown): value is SocialContent {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !value.id.trim()) return false;
  if (typeof value.platform !== "string" || !VALID_PLATFORMS.has(value.platform as SocialPlatform)) {
    return false;
  }
  if (!isRecord(value.creator) || typeof value.creator.handle !== "string") return false;
  if (typeof value.publishedAt !== "string") return false;
  if (typeof value.viewsCount !== "number" || !Number.isFinite(value.viewsCount)) return false;
  if (!Array.isArray(value.frames)) return false;
  if (!isRecord(value.provenance) || value.provenance.provider !== "oriane") return false;
  return true;
}

function isContentAnalysis(value: unknown): value is ContentAnalysis {
  if (!isRecord(value)) return false;
  if (typeof value.contentId !== "string" || !value.contentId.trim()) return false;
  if (typeof value.relevance !== "number" || !Number.isFinite(value.relevance)) return false;
  if (typeof value.reason !== "string") return false;
  if (!isStringArray(value.tags)) return false;
  if (!Array.isArray(value.claims) || !value.claims.every((c) => isRecord(c) && typeof c.text === "string" && Array.isArray(c.evidence))) {
    return false;
  }
  if (!Array.isArray(value.entities) || !value.entities.every((e) => isRecord(e) && typeof e.id === "string" && typeof e.name === "string")) {
    return false;
  }
  return true;
}

function isCluster(value: unknown): value is Cluster {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !value.id.trim()) return false;
  if (typeof value.label !== "string") return false;
  if (!Array.isArray(value.entities) || !value.entities.every((e) => isRecord(e) && typeof e.id === "string" && typeof e.name === "string")) {
    return false;
  }
  if (!isStringArray(value.supportingContentIds)) return false;
  return true;
}

function isReaction(value: unknown): value is Reaction {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || !value.id.trim()) return false;
  if (typeof value.type !== "string" || !VALID_REACTION_TYPES.has(value.type as ReactionType)) {
    return false;
  }
  if (value.contentId !== undefined && typeof value.contentId !== "string") return false;
  if (value.note !== undefined && typeof value.note !== "string") return false;
  if (typeof value.createdAt !== "string") return false;
  return true;
}

function isRankedContent(value: unknown): value is RankedContent {
  if (!isRecord(value)) return false;
  if (typeof value.contentId !== "string" || !value.contentId.trim()) return false;
  if (typeof value.score !== "number" || !Number.isFinite(value.score)) return false;
  if (!Array.isArray(value.signals)) return false;
  return value.signals.every(
    (s) =>
      isRecord(s) &&
      typeof s.kind === "string" &&
      VALID_SIGNAL_KINDS.has(s.kind as RankingSignal["kind"]) &&
      typeof s.score === "number" &&
      Number.isFinite(s.score) &&
      typeof s.reason === "string",
  );
}

function validateProject(value: unknown): string | null {
  if (!isRecord(value)) return "project must be a JSON object.";
  if (typeof value.id !== "string" || !value.id.trim()) return "project.id must be a non-empty string.";

  if (!isRecord(value.intent)) return "project.intent must be an object.";
  const intent = value.intent;
  if (typeof intent.rawIntent !== "string" || !intent.rawIntent.trim()) {
    return "project.intent.rawIntent must be a non-empty string.";
  }
  if (typeof intent.goal !== "string" || !intent.goal.trim()) {
    return "project.intent.goal must be a non-empty string.";
  }
  if (typeof intent.domain !== "string" || !intent.domain.trim()) {
    return "project.intent.domain must be a non-empty string.";
  }
  if (
    typeof intent.outcomeType !== "string" ||
    !VALID_OUTCOME_TYPES.has(intent.outcomeType as OutcomeType)
  ) {
    return "project.intent.outcomeType must be a valid OutcomeType.";
  }
  if (!isRecord(intent.constraints)) return "project.intent.constraints must be an object.";
  if (!isRecord(intent.preferences)) return "project.intent.preferences must be an object.";
  if (!Array.isArray(intent.discoveryTasks)) return "project.intent.discoveryTasks must be an array.";

  if (value.preferences !== undefined && !isRecord(value.preferences)) {
    return "project.preferences must be an object.";
  }

  if (!isRecord(value.discovery)) return "project.discovery must be an object.";
  const discovery = value.discovery;
  if (!Array.isArray(discovery.content) || !discovery.content.every(isSocialContent)) {
    return "project.discovery.content must be an array of valid SocialContent objects.";
  }
  if (!Array.isArray(discovery.analyses) || !discovery.analyses.every(isContentAnalysis)) {
    return "project.discovery.analyses must be an array of valid ContentAnalysis objects.";
  }
  if (!Array.isArray(discovery.clusters) || !discovery.clusters.every(isCluster)) {
    return "project.discovery.clusters must be an array of valid Cluster objects.";
  }

  if (!Array.isArray(value.reactions) || !value.reactions.every(isReaction)) {
    return "project.reactions must be an array of valid Reaction objects.";
  }
  if (!isStringArray(value.savedContentIds)) {
    return "project.savedContentIds must be an array of strings.";
  }

  return null;
}

function badRequest(message: string): Response {
  return Response.json(
    { ok: false, error: { code: "invalid_request", message } } satisfies OutcomeRouteResponse,
    { status: 400 },
  );
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Request body must be valid JSON.");
  }

  if (!isRecord(body)) {
    return badRequest("Request body must be a JSON object.");
  }

  const projectError = validateProject(body.project);
  if (projectError) {
    return badRequest(projectError);
  }

  let providedRanking: RankedContent[] | null = null;
  if (body.ranking !== undefined) {
    if (!Array.isArray(body.ranking) || !body.ranking.every(isRankedContent)) {
      return badRequest("ranking must be an array of valid RankedContent objects.");
    }
    providedRanking = body.ranking;
  }

  if (body.refineNote !== undefined && typeof body.refineNote !== "string") {
    return badRequest("refineNote must be a string.");
  }

  const baseProject = body.project as Project;
  const refineNote = typeof body.refineNote === "string" ? body.refineNote.trim() : "";

  // Record refinement note BEFORE ranking so refinement terms influence ranking scores
  const workingProject = refineNote
    ? applyReaction(baseProject, {
        id: `rx-refine-${slugify(refineNote)}-${Date.now()}`,
        type: "refine",
        note: refineNote,
        createdAt: new Date().toISOString(),
      })
    : baseProject;

  const ranking =
    providedRanking ??
    rankContent(
      {
        intent: workingProject.intent,
        preferences: workingProject.preferences ?? {},
        reactions: workingProject.reactions,
      },
      workingProject.discovery,
    );

  // Reconcile outcome with latest ranking and reactions (dropping rejected sources)
  // while preserving any user-added/edited sections, items, and tasks.
  const rebuilt = buildOutcome(workingProject, ranking);
  const outcome = mergeOutcomePreservingEdits(baseProject.outcome, rebuilt);
  const adaptation = buildAdaptationTrace(workingProject.reactions, workingProject.discovery, ranking);

  return Response.json(
    { ok: true, data: { outcome, ranking, adaptation } } satisfies OutcomeRouteResponse,
    { status: 200 },
  );
}
