import type { DiscoveryResult } from "./discovery";
import type { Intent, OutcomeType, PreferenceValues } from "./intent";

export type ReactionType =
  | "love"
  | "not_my_vibe"
  | "more_like_this"
  | "alternatives"
  | "reality_check"
  | "save"
  | "refine";

export type Reaction = {
  id: string;
  type: ReactionType;
  contentId?: string;
  note?: string;
  createdAt: string;
};

export type RankingSignal = {
  kind: "intent" | "preference" | "relevance" | "reaction" | "diversity" | "evidence" | "novelty";
  score: number;
  reason: string;
};

export type RankedContent = { contentId: string; score: number; signals: RankingSignal[] };

export type OutcomeTask = {
  id: string;
  title: string;
  description?: string;
  completed?: boolean;
  supportingContentIds: string[];
};

export type OutcomeItem = {
  id: string;
  title: string;
  description?: string;
  supportingContentIds: string[];
  tasks: OutcomeTask[];
};

export type OutcomeSection = {
  id: string;
  title: string;
  supportingContentIds: string[];
  items: OutcomeItem[];
};

export type Outcome = {
  id: string;
  type: OutcomeType;
  format?: Exclude<OutcomeType, "experience_plan"> | "lookbook" | "experience_collection";
  title: string;
  sections: OutcomeSection[];
};

export type Project = {
  id: string;
  title: string;
  intent: Intent;
  preferences: PreferenceValues;
  discovery: DiscoveryResult;
  reactions: Reaction[];
  savedContentIds: string[];
  outcome: Outcome | null;
  createdAt: string;
  updatedAt: string;
};
