import { z } from "zod";
import type { ApiError, DiscoverResponse, IntentResponse, RealityCheckResponse } from "../lib/contracts";

const string = z.string();
const number = z.number();
const strings = z.array(string);
const preferenceValues = z.record(string, z.union([string, number, z.boolean(), strings]));
const option = z.object({ value: string, label: string });
const control = z.object({ id: string, label: string, required: z.boolean().optional() });
const preferenceControl = z.union([
  control.extend({ type: z.enum(["select", "multi_select"]), options: z.array(option) }),
  control.extend({ type: z.enum(["text", "date"]), placeholder: string.optional() }),
  control.extend({
    type: z.literal("number"),
    min: number.optional(),
    max: number.optional(),
    step: number.optional(),
    unit: string.optional(),
  }),
  control.extend({ type: z.literal("toggle") }),
]);
const discoveryTask = z.object({
  id: string,
  label: string,
  objective: string,
  queries: z.array(z.object({ strategy: z.enum(["caption", "visual"]), text: string })),
});
const intent = z.object({
  rawIntent: string,
  goal: string,
  domain: string,
  context: string.optional(),
  constraints: preferenceValues,
  preferences: preferenceValues,
  discoveryTasks: z.array(discoveryTask),
  outcomeType: z.enum([
    "itinerary", "mood_board", "experience_plan", "learning_journey",
    "comparison_board", "opportunity_board", "action_plan",
  ]),
  confidence: number,
  clarifications: z.array(z.object({ id: string, question: string, options: z.array(option) })),
});

const evidenceBase = z.object({ id: string, text: string });
const evidence = z.union([
  evidenceBase.extend({
    kind: z.enum(["observed", "creator_statement"]),
    contentId: string,
    source: z.enum(["caption", "transcript", "ocr", "frame", "metadata"]),
    timestampSeconds: number.optional(),
  }),
  evidenceBase.extend({
    kind: z.literal("verified_fact"), sourceUrl: string, contentId: string.optional(),
  }),
  evidenceBase.extend({ kind: z.literal("unavailable"), contentId: string.optional() }),
]);
const claim = z.object({ id: string, text: string, evidence: z.tuple([evidence]).rest(evidence) });
const entity = z.object({ id: string, name: string, kind: string, supportingContentIds: strings });
const socialContent = z.object({
  id: string,
  platform: z.enum(["instagram", "tiktok", "youtube"]),
  creator: z.object({ handle: string, displayName: string.nullable() }),
  publishedAt: string,
  viewsCount: number,
  thumbnailUrl: string.nullable(),
  frames: z.array(z.object({ url: string, timestampSeconds: number, ocrExcerpt: string.optional() })),
  captionExcerpt: string.nullable(),
  transcriptExcerpt: string.nullable(),
  ocrExcerpt: string.nullable(),
  originalUrl: string.nullable(),
  embedUrl: string.nullable(),
  provenance: z.object({
    provider: z.literal("oriane"),
    requestId: string,
    retrievedAt: string,
    mode: z.enum(["live", "cache"]),
  }),
});
const discovery = z.object({
  content: z.array(socialContent),
  analyses: z.array(z.object({
    contentId: string,
    relevance: number,
    reason: string,
    tags: strings,
    claims: z.array(claim),
    entities: z.array(entity),
  })),
  clusters: z.array(z.object({ id: string, label: string, entities: z.array(entity), supportingContentIds: strings })),
});
const ranking = z.array(z.object({
  contentId: string,
  score: number,
  signals: z.array(z.object({
    kind: z.enum(["intent", "preference", "relevance", "reaction", "diversity", "evidence", "novelty"]),
    score: number,
    reason: string,
  })),
}));
const apiError = z.object({
  code: z.enum(["invalid_request", "unauthorized", "rate_limited", "not_implemented", "unavailable"]),
  message: string,
}) satisfies z.ZodType<ApiError>;

function response<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), data }),
    z.object({ ok: z.literal(false), error: apiError }),
  ]);
}

export const intentResponse = response(z.object({
  intent,
  preferenceSchema: z.object({ controls: z.array(preferenceControl) }),
})) satisfies z.ZodType<IntentResponse>;

export const discoverResponse = response(discovery.extend({
  plan: z.object({ tasks: z.array(discoveryTask) }),
  ranking,
})) satisfies z.ZodType<DiscoverResponse>;

export const realityCheckResponse = response(discovery.extend({
  status: z.enum(["compared", "unavailable"]),
  summary: string,
  claims: z.array(claim),
})) satisfies z.ZodType<RealityCheckResponse>;
