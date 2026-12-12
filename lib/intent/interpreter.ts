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
  extractMoneyConstraints,
  FALLBACK_DOMAIN,
  normalizeAnswerValue,
  type DomainDefinition,
} from "./domains";
import { hasPreferenceValue } from "./values";

const CONSTRAINT_KEYS = new Set([
  "destination",
  "durationDays",
  "budget",
  "budgetText",
  "accommodationBudget",
  "accommodationBudgetText",
  "flightBudget",
  "flightBudgetText",
  "exclusions",
  "companions",
  "room",
  "spaceConstraint",
  "renterFriendly",
  "occasion",
  "setting",
  "city",
  "season",
  "cuisine",
  "dish",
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

function boundExtractedValues(values: PreferenceValues): PreferenceValues {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key,
    typeof value === "string" ? value.slice(0, 200).trimEnd()
      : Array.isArray(value) ? value.slice(0, 24).map((item) => item.slice(0, 200).trimEnd()) : value,
  ]));
}

function formatGoal(rawIntent: string): string {
  const cleaned = rawIntent
    .trim()
    .replace(/^(?:i\s+want\s+to|i\s+need|i'd\s+like\s+to|i\s+would\s+like\s+to|help\s+me\s+(?:to\s+)?|looking\s+to|trying\s+to|plan\s+to)\s+/i, "")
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
  return interpretRequest(request, extraDomains);
}

function interpretRequest(
  request: IntentRequest,
  extraDomains: DomainDefinition[],
  previousDomain?: DomainDefinition,
): IntentResult {
  const rawIntent = request.rawIntent.trim();
  if (!rawIntent) {
    throw new Error("rawIntent must be a non-empty string.");
  }

  const exclusions = [...rawIntent.matchAll(
    /\b(?:without|excluding|except(?: for)?|avoid(?:ing)?|that (?:aren['’]t|isn['’]t|are not|is not|don['’]t include))\s+[^,;.!?—]+/gi,
  )].map(([clause]) => clause.trim());
  const positiveText = exclusions.reduce((text, clause) => text.replace(clause, ""), rawIntent);
  const classification =
    extraDomains.length > 0
      ? classifyWithExtras(positiveText, extraDomains)
      : classifyDomain(positiveText);
  return buildIntent(rawIntent, positiveText, exclusions, request.answers,
    classification.domain === FALLBACK_DOMAIN && previousDomain ? { domain: previousDomain, score: 0 } : classification);
}

function buildIntent(
  rawIntent: string, positiveText: string, exclusions: string[], answers: PreferenceValues | undefined,
  classification: { domain: DomainDefinition; score: number },
): IntentResult {
  const { domain, score } = classification;

  const extracted = domain.extract(positiveText, positiveText.toLowerCase());
  const money = extractMoneyConstraints(positiveText);
  if ((money.accommodationBudget || money.flightBudget) && !money.budget) delete extracted.constraints.budget;
  Object.assign(extracted.constraints, money);
  if (exclusions.length) extracted.constraints.exclusions = exclusions;
  extracted.constraints = boundExtractedValues(extracted.constraints);
  extracted.preferences = boundExtractedValues(extracted.preferences);
  const baseSchema = domain.buildPreferenceSchema(extracted, {
    ...extracted.constraints,
    ...extracted.preferences,
  });

  const constraints: PreferenceValues = { ...extracted.constraints };
  const preferences: PreferenceValues = { ...extracted.preferences };

  if (answers) {
    for (const [key, rawValue] of Object.entries(answers)) {
      if (rawValue === undefined || rawValue === null) continue;
      const coerced = coerceAnswerForControl(key, rawValue, baseSchema.controls);
      if ((key === "budget" || key === "accommodationBudget" || key === "flightBudget") && coerced !== constraints[key]) {
        delete constraints[`${key}Text`];
      }
      const isConstraint = CONSTRAINT_KEYS.has(key) || Object.hasOwn(extracted.constraints, key);
      delete constraints[key];
      delete preferences[key];
      if (!hasPreferenceValue(coerced)) continue;

      if (isConstraint) {
        constraints[key] = coerced;
      } else {
        preferences[key] = coerced;
      }
    }
  }

  const merged: PreferenceValues = { ...constraints, ...preferences };
  const preferenceSchema = domain.buildPreferenceSchema(extracted, merged);
  const clarifications = domain.buildClarifications(extracted, merged)
    .filter(({ id }) => !Object.hasOwn(merged, id) && !(answers && Object.hasOwn(answers, id)));
  const missingInfo = [...new Set([
    ...clarifications.map(({ id }) => id),
    ...preferenceSchema.controls.filter(({ id, required }) => required && !hasPreferenceValue(merged[id])).map(({ id }) => id),
  ])];
  const exclusionsNote = Array.isArray(merged.exclusions) ? merged.exclusions.join("; ") : "";
  const discoveryTasks = domain.buildDiscoveryTasks(rawIntent, extracted, merged).map((task) => ({
    ...task,
    label: task.label.slice(0, 300).trimEnd(),
    objective: (exclusionsNote ? `${task.objective} Honor exclusions: ${exclusionsNote}.` : task.objective).slice(0, 500).trimEnd(),
    queries: task.queries.map((query) => ({ ...query, text: query.text.slice(0, 500).trimEnd() })),
  }));
  const confidence = computeConfidence(domain, score, constraints, preferences, clarifications.length);

  const intent: Intent = {
    rawIntent,
    goal: formatGoal(rawIntent).slice(0, 500).trimEnd(),
    domain: domain.id,
    context: [
      extracted.context,
      constraints.budgetText ? `Budget: ${constraints.budgetText}` : undefined,
      constraints.accommodationBudgetText ? `Accommodation budget: ${constraints.accommodationBudgetText}` : undefined,
      exclusionsNote || undefined,
    ].filter(Boolean).join(" · ").slice(0, 1000).trimEnd() || undefined,
    constraints,
    preferences,
    discoveryTasks,
    outcomeType: domain.outcomeType,
    confidence,
    clarifications,
    missingInfo,
    discoveryCategories: discoveryTasks.map(({ label }) => label),
    readyForDiscovery: missingInfo.length === 0,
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

  return interpretRequest({ rawIntent: combinedRaw, answers: mergedAnswers }, [],
    BUILTIN_DOMAINS.find(({ id }) => id === current.domain));
}
