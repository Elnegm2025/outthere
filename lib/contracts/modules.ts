import type { DiscoverRequest, IntentRequest, IntentResult, RealityCheckRequest, RealityCheckResult } from "./api";
import type { Cluster, ContentAnalysis, DiscoveryResult, SocialContent } from "./discovery";
import type { DiscoveryPlan, DiscoveryTask, Intent } from "./intent";
import type { Outcome, Project, RankedContent, Reaction } from "./project";

export type IntentInterpreter = (request: IntentRequest) => Promise<IntentResult>;
export type DiscoveryPlanner = (request: DiscoverRequest) => DiscoveryPlan;
export type OrianeAdapter = (task: DiscoveryTask) => Promise<SocialContent[]>;
export type ContentAnalyzer = (intent: Intent, content: SocialContent) => Promise<ContentAnalysis>;
export type ContentClusterer = (analyses: ContentAnalysis[]) => Cluster[];
export type RealityChecker = (request: RealityCheckRequest) => Promise<RealityCheckResult>;
export type Ranker = (request: DiscoverRequest, discovery: DiscoveryResult) => RankedContent[];
export type ReactionHandler = (project: Project, reaction: Reaction) => Project;
export type OutcomeBuilder = (project: Project, ranking: RankedContent[]) => Outcome;

export interface ProjectStore {
  list(): Project[];
  get(id: string): Project | null;
  save(project: Project): void;
  remove(id: string): void;
}
