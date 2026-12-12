import type {
  Intent,
  IntentInterpreter,
  IntentRequest,
  IntentResult,
  PreferenceControl,
  PreferenceValues,
} from "../contracts";
import {
  BUILTIN_DOMAINS,
  classifyDomain,
  FALLBACK_DOMAIN,
  normalizeAnswerValue,
  type DomainDefinition,
} from "./domains";

const CONSTRAINT_KEYS = new Set([
  "destination",
  "durationDays",
  "budget",
  "companions",
  "room",
  "spaceConstraint",
  "renterFriendly",
  "occasion",
  "setting",
  "city",
  "season",
  "cuisine",
  "skillLevel",
  "dietary",
  "availableTime",
  "topic",
  "weeklyTime",
  "category",
  "useCase",
  "industry",
  "targetAudience",
  "timeframe",
  "focus",
]);

function formatGoal(rawIntent: string): string {
  const cleaned = rawIntent
    .trim()
    .replace(/^(?:i\s+want\s+to|i'd\s+like\s+to|i\s+would\s+like\s+to|help\s+me\s+(?:to\s+)?|looking\s+to|trying\s+to|plan\s+to)\s+/i, "")
    .replace(/[.!?\s]+$/, "")
    .trim();

  if (!cleaned) return rawIntent.trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function coerceAnswerForControl(
  key: string,
  value: PreferenceValues[string],
  controls: PreferenceControl[],
): PreferenceValues[string] {
  const control = controls.find((c) => c.id === key);
  const normalized = normalizeAnswerValue(value);

  if (!control) return normalized;

  if (control.type === "multi_select") {
    if (Array.isArray(normalized)) return normalized;
    if (typeof normalized === "string" && normalized.length > 0) return [normalized];
    return [];
  }

  if (control.type === "number") {
    if (typeof normalized === "number") return normalized;
    if (typeof normalized === "string") {
      const parsed = Number.parseFloat(normalized);
      if (Number.isFinite(parsed)) return parsed;
    }
  }

  if (control.type === "toggle") {
    if (typeof normalized === "boolean") return normalized;
    if (typeof normalized === "string") {
      return normalized.toLowerCase() === "true" || normalized.toLowerCase() === "yes";
    }
  }

  return normalized;
}

function computeConfidence(
  domain: DomainDefinition,
  matchScore: number,
  constraints: PreferenceValues,
  preferences: PreferenceValues,
  clarificationCount: number,
): number {
  const base = domain.id === FALLBACK_DOMAIN.id ? 0.48 : Math.min(0.84, 0.58 + matchScore * 0.055);
  const detailBoost = Math.min(
    0.16,
    (Object.keys(constraints).length + Object.keys(preferences).length) * 0.035,
  );
  const missingPenalty = clarificationCount * 0.03;
  const raw = base + detailBoost - missingPenalty;
  return Math.round(Math.max(0.35, Math.min(0.96, raw)) * 100) / 100;
}

export function interpretIntentSync(
  request: IntentRequest,
  extraDomains: DomainDefinition[] = [],
): IntentResult {
  const rawIntent = request.rawIntent.trim();
  if (!rawIntent) {
    throw new Error("rawIntent must be a non-empty string.");
  }

  const normalized = rawIntent.toLowerCase();
  const classification =
    extraDomains.length > 0
      ? classifyWithExtras(rawIntent, extraDomains)
      : classifyDomain(rawIntent);
  const { domain, score } = classification;

  const extracted = domain.extract(rawIntent, normalized);
  const baseSchema = domain.buildPreferenceSchema(extracted, {
    ...extracted.constraints,
    ...extracted.preferences,
  });

  const constraints: PreferenceValues = { ...extracted.constraints };
  const preferences: PreferenceValues = { ...extracted.preferences };

  if (request.answers) {
    for (const [key, rawValue] of Object.entries(request.answers)) {
      if (rawValue === undefined || rawValue === null) continue;
      const coerced = coerceAnswerForControl(key, rawValue, baseSchema.controls);
      const isEmpty =
        (typeof coerced === "string" && coerced.length === 0) ||
        (Array.isArray(coerced) && coerced.length === 0);

      if (isEmpty) {
        delete constraints[key];
        delete preferences[key];
        continue;
      }

      if (CONSTRAINT_KEYS.has(key)) {
        constraints[key] = coerced;
      } else {
        preferences[key] = coerced;
      }
    }
  }

  const merged: PreferenceValues = { ...constraints, ...preferences };
  const preferenceSchema = domain.buildPreferenceSchema(extracted, merged);
  const clarifications = domain.buildClarifications(extracted, merged);
  const discoveryTasks = domain.buildDiscoveryTasks(rawIntent, extracted, merged);
  const confidence = computeConfidence(domain, score, constraints, preferences, clarifications.length);

  const intent: Intent = {
    rawIntent,
    goal: formatGoal(rawIntent),
    domain: domain.id,
    context: extracted.context,
    constraints,
    preferences,
    discoveryTasks,
    outcomeType: domain.outcomeType,
    confidence,
    clarifications,
  };

  return { intent, preferenceSchema };
}

function classifyWithExtras(
  rawIntent: string,
  extraDomains: DomainDefinition[],
): { domain: DomainDefinition; score: number } {
  const base = classifyDomain(rawIntent);
  const normalized = rawIntent.toLowerCase();
  let best = base.domain;
  let bestScore = base.score;

  for (const domain of extraDomains) {
    let score = 0;
    for (const phrase of domain.phrases) {
      if (normalized.includes(phrase)) score += 3;
    }
    for (const keyword of domain.keywords) {
      if (new RegExp(`\\b${keyword}\\b`, "i").test(normalized)) score += 1.5;
    }
    if (score > bestScore) {
      bestScore = score;
      best = domain;
    }
  }

  return { domain: best, score: bestScore };
}

export const interpretIntent: IntentInterpreter = async (request) => {
  return interpretIntentSync(request);
};

export async function refineIntent(
  current: Intent,
  note: string,
  answers?: PreferenceValues,
): Promise<IntentResult> {
  const trimmedNote = note.trim();
  const combinedRaw = trimmedNote ? `${current.rawIntent} — ${trimmedNote}` : current.rawIntent;
  const mergedAnswers: PreferenceValues = {
    ...current.constraints,
    ...current.preferences,
    ...answers,
  };

  const result = interpretIntentSync({ rawIntent: combinedRaw, answers: mergedAnswers });

  // Preserve the user's original domain if the refinement note is short/modifier-only
  if (
    result.intent.domain === FALLBACK_DOMAIN.id &&
    current.domain !== FALLBACK_DOMAIN.id
  ) {
    const existingDomain = BUILTIN_DOMAINS.find((d) => d.id === current.domain);
    if (existingDomain) {
      const extracted = existingDomain.extract(combinedRaw, combinedRaw.toLowerCase());
      const constraints = { ...current.constraints, ...extracted.constraints, ...answers };
      const preferences = { ...current.preferences, ...extracted.preferences };
      const merged = { ...constraints, ...preferences };
      return {
        intent: {
          ...current,
          rawIntent: combinedRaw,
          goal: formatGoal(combinedRaw),
          constraints,
          preferences,
          discoveryTasks: existingDomain.buildDiscoveryTasks(combinedRaw, extracted, merged),
          clarifications: existingDomain.buildClarifications(extracted, merged),
          context: trimmedNote ? `${current.context ?? current.goal} (${trimmedNote})` : current.context,
        },
        preferenceSchema: existingDomain.buildPreferenceSchema(extracted, merged),
      };
    }
  }

  return result;
}
