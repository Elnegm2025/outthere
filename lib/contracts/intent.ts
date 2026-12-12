export type PreferenceValue = string | number | boolean | string[];
export type PreferenceValues = Record<string, PreferenceValue>;

export type PreferenceOption = { value: string; label: string };
type Control = { id: string; label: string; required?: boolean };

export type PreferenceControl = Control & (
  | { type: "select" | "multi_select"; options: PreferenceOption[] }
  | { type: "text" | "date"; placeholder?: string }
  | { type: "number"; min?: number; max?: number; step?: number; unit?: string }
  | { type: "toggle" }
);

export type PreferenceSchema = { controls: PreferenceControl[] };
export type Clarification = { id: string; question: string; options: PreferenceOption[] };

export type OutcomeType =
  | "itinerary"
  | "mood_board"
  | "experience_plan"
  | "learning_journey"
  | "comparison_board"
  | "opportunity_board"
  | "action_plan";

export type DiscoveryQuery = {
  strategy: "caption" | "visual";
  text: string;
};

export type DiscoveryTask = {
  id: string;
  label: string;
  objective: string;
  queries: DiscoveryQuery[];
};

export type DiscoveryPlan = { tasks: DiscoveryTask[] };

export type Intent = {
  rawIntent: string;
  goal: string;
  domain: string;
  context?: string;
  constraints: PreferenceValues;
  preferences: PreferenceValues;
  discoveryTasks: DiscoveryTask[];
  outcomeType: OutcomeType;
  confidence: number;
  clarifications: Clarification[];
  missingInfo?: string[];
  discoveryCategories?: string[];
  readyForDiscovery?: boolean;
};
