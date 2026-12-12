import type { Claim, DiscoveryResult } from "./discovery";
import type { DiscoveryPlan, Intent, PreferenceSchema, PreferenceValues } from "./intent";
import type { RankedContent, Reaction } from "./project";

export type IntentRequest = { rawIntent: string; answers?: PreferenceValues };
export type IntentResult = { intent: Intent; preferenceSchema: PreferenceSchema };

export type DiscoverRequest = {
  intent: Intent;
  preferences: PreferenceValues;
  reactions?: Reaction[];
};
export type DiscoverResult = DiscoveryResult & {
  plan: DiscoveryPlan;
  ranking: RankedContent[];
};

export type RealityCheckRequest = { intent: Intent; preferences?: PreferenceValues; contentId: string; entityId?: string };
export type RealityCheckResult = DiscoveryResult & {
  status: "compared" | "unavailable";
  summary: string;
  claims: Claim[];
};

export type ApiError = {
  code: "invalid_request" | "unauthorized" | "rate_limited" | "not_implemented" | "unavailable";
  message: string;
};

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };
export type IntentResponse = ApiResponse<IntentResult>;
export type DiscoverResponse = ApiResponse<DiscoverResult>;
export type RealityCheckResponse = ApiResponse<RealityCheckResult>;
