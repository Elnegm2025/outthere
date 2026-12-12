import type { DiscoverRequest, Intent, PreferenceValues, Reaction, RealityCheckRequest } from "../contracts";

const outcomes = new Set(["itinerary", "mood_board", "experience_plan", "learning_journey", "comparison_board", "opportunity_board", "action_plan"]);
const reactions = new Set(["love", "not_my_vibe", "more_like_this", "alternatives", "reality_check", "save", "refine"]);

const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 300): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const optional = (value: unknown, max?: number) => value === undefined || text(value, max);
const array = <T>(value: unknown, max: number, item: (entry: unknown) => entry is T): value is T[] =>
  Array.isArray(value) && value.length <= max && value.every(item);

function preferences(value: unknown): value is PreferenceValues {
  return object(value) && Object.entries(value).length <= 32 && Object.entries(value).every(([key, item]) =>
    text(key, 100) && (typeof item === "string" && item.length <= 500 || typeof item === "boolean"
      || typeof item === "number" && Number.isFinite(item) || array(item, 24, (entry): entry is string => text(entry, 300))));
}

function intent(value: unknown): value is Intent {
  return object(value) && text(value.rawIntent, 2000) && text(value.goal, 500) && text(value.domain, 100) && optional(value.context, 1000)
    && preferences(value.constraints) && preferences(value.preferences)
    && typeof value.outcomeType === "string" && outcomes.has(value.outcomeType)
    && typeof value.confidence === "number" && value.confidence >= 0 && value.confidence <= 1
    && array(value.clarifications, 12, (entry): entry is Intent["clarifications"][number] =>
      object(entry) && text(entry.id, 100) && text(entry.question, 500) && array(entry.options, 24,
        (option): option is { value: string; label: string } => object(option) && text(option.value) && text(option.label)))
    && array(value.discoveryTasks, 12, (entry): entry is Intent["discoveryTasks"][number] =>
      object(entry) && text(entry.id, 100) && text(entry.label) && text(entry.objective, 500)
      && array(entry.queries, 12, (query): query is Intent["discoveryTasks"][number]["queries"][number] => object(query)
        && (query.strategy === "caption" || query.strategy === "visual") && text(query.text, 500)));
}

export function discoverRequest(value: unknown): value is DiscoverRequest {
  return object(value) && intent(value.intent) && preferences(value.preferences)
    && (value.reactions === undefined || array(value.reactions, 250, (entry): entry is Reaction => object(entry)
      && text(entry.id, 100) && typeof entry.type === "string" && reactions.has(entry.type) && optional(entry.note, 1000)
      && optional(entry.contentId, 100) && text(entry.createdAt, 100)));
}

export function realityRequest(value: unknown): value is RealityCheckRequest {
  return object(value) && intent(value.intent) && (value.preferences === undefined || preferences(value.preferences))
    && text(value.contentId, 100) && optional(value.entityId, 300);
}

export async function boundedJson(request: Request): Promise<unknown> {
  const max = 128 * 1024;
  if (!request.body || Number(request.headers.get("content-length")) > max) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
