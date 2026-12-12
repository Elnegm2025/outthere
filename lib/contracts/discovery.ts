export type SocialPlatform = "instagram" | "tiktok" | "youtube";
export type SourceMode = "live" | "cache";

export type ContentProvenance = {
  provider: "oriane";
  requestId: string;
  mode: SourceMode;
  retrievedAt: string;
};

export type SocialFrame = {
  url: string;
  timestampSeconds: number;
  ocrExcerpt?: string;
};

export type SocialContent = {
  id: string;
  platform: SocialPlatform;
  creator: { handle: string; displayName: string | null };
  publishedAt: string;
  viewsCount: number;
  thumbnailUrl: string | null;
  frames: SocialFrame[];
  captionExcerpt: string | null;
  transcriptExcerpt: string | null;
  ocrExcerpt: string | null;
  originalUrl: string | null;
  embedUrl: string | null;
  provenance: ContentProvenance;
};

export type Evidence = {
  id: string;
  text: string;
} & (
  | {
    kind: "observed" | "creator_statement";
    contentId: string;
    source: "caption" | "transcript" | "ocr" | "frame" | "metadata";
    timestampSeconds?: number;
  }
  | { kind: "verified_fact"; sourceUrl: string; contentId?: string }
  | { kind: "unavailable"; contentId?: string }
);

export type Claim = { id: string; text: string; evidence: [Evidence, ...Evidence[]] };

export type Entity = {
  id: string;
  name: string;
  kind: string;
  supportingContentIds: string[];
};

export type Cluster = {
  id: string;
  label: string;
  entities: Entity[];
  supportingContentIds: string[];
};

export type ContentAnalysis = {
  contentId: string;
  relevance: number;
  reason: string;
  tags: string[];
  claims: Claim[];
  entities: Entity[];
};

export type DiscoveryStage = {
  id: "understanding" | "discovering" | "perspectives" | "curating";
  status: "done" | "skipped" | "failed";
  detail: string;
  startedAt: string;
  finishedAt: string;
};

export type DiscoveryResult = {
  content: SocialContent[];
  analyses: ContentAnalysis[];
  clusters: Cluster[];
  stages?: DiscoveryStage[];
  liveAvailability?: {
    reason: "credit_ceiling" | "request_limit" | "rate_limit" | "concurrency_limit" | "unavailable";
    message: string;
  };
};
