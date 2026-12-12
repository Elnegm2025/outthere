import type { ApiResponse, Outcome, Project, RankedContent } from "../../../lib/contracts";
import { buildOutcome, refineOutcome } from "../../../lib/outcome";
import { buildAdaptationTrace, rankContent, type AdaptationTrace } from "../../../lib/ranking";

type OutcomeRouteData = {
  outcome: Outcome;
  ranking: RankedContent[];
  adaptation: AdaptationTrace;
};

type OutcomeRouteResponse = ApiResponse<OutcomeRouteData>;

function badRequest(message: string): Response {
  return Response.json(
    { ok: false, error: { code: "invalid_request", message } } satisfies OutcomeRouteResponse,
    { status: 400 },
  );
}

function isProjectLike(value: unknown): value is Project {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id.trim()) return false;
  if (!obj.intent || typeof obj.intent !== "object") return false;
  const intent = obj.intent as Record<string, unknown>;
  if (typeof intent.rawIntent !== "string" || typeof intent.goal !== "string") return false;
  if (!obj.discovery || typeof obj.discovery !== "object") return false;
  const discovery = obj.discovery as Record<string, unknown>;
  if (!Array.isArray(discovery.content) || !Array.isArray(discovery.analyses) || !Array.isArray(discovery.clusters)) {
    return false;
  }
  if (!Array.isArray(obj.reactions) || !Array.isArray(obj.savedContentIds)) return false;
  return true;
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("Request body must be valid JSON.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return badRequest("Request body must be a JSON object.");
  }

  const record = body as Record<string, unknown>;
  if (!isProjectLike(record.project)) {
    return badRequest("project must be a valid Project object with intent and discovery data.");
  }

  const project = record.project;
  const providedRanking = Array.isArray(record.ranking) ? (record.ranking as RankedContent[]) : null;
  const refineNote = typeof record.refineNote === "string" ? record.refineNote.trim() : "";

  const ranking =
    providedRanking ??
    rankContent(
      {
        intent: project.intent,
        preferences: project.preferences ?? {},
        reactions: project.reactions,
      },
      project.discovery,
    );

  const finalProject = refineNote ? refineOutcome(project, ranking, refineNote) : project;
  const outcome = finalProject.outcome ?? buildOutcome(finalProject, ranking);
  const adaptation = buildAdaptationTrace(finalProject.reactions, finalProject.discovery, ranking);

  return Response.json(
    { ok: true, data: { outcome, ranking, adaptation } } satisfies OutcomeRouteResponse,
    { status: 200 },
  );
}
