import type { IntentResponse, PreferenceValue, PreferenceValues } from "../../../lib/contracts";
import { interpretIntent } from "../../../lib/intent/interpreter";

const MAX_INTENT_LENGTH = 1000;

function isPreferenceValue(value: unknown): value is PreferenceValue {
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number" && Number.isFinite(value)) return true;
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return true;
  return false;
}

function parseAnswers(raw: unknown): PreferenceValues | null {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const result: PreferenceValues = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || key.length > 64) return null;
    if (!isPreferenceValue(value)) return null;
    result[key] = value;
  }
  return result;
}

function badRequest(message: string): Response {
  return Response.json(
    { ok: false, error: { code: "invalid_request", message } } satisfies IntentResponse,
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

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return badRequest("Request body must be a JSON object.");
  }

  const record = body as Record<string, unknown>;
  if (typeof record.rawIntent !== "string") {
    return badRequest("rawIntent is required and must be a string.");
  }

  const rawIntent = record.rawIntent.trim();
  if (rawIntent.length === 0) {
    return badRequest("rawIntent must not be empty.");
  }
  if (rawIntent.length > MAX_INTENT_LENGTH) {
    return badRequest(`rawIntent must be ${MAX_INTENT_LENGTH} characters or fewer.`);
  }

  const answers = parseAnswers(record.answers);
  if (answers === null) {
    return badRequest("answers must be an object mapping preference IDs to string, number, boolean, or string[] values.");
  }

  const data = await interpretIntent({ rawIntent, answers });
  return Response.json({ ok: true, data } satisfies IntentResponse, { status: 200 });
}
