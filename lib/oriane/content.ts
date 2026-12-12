import type { ContentProvenance, SocialContent } from "../contracts";
import type { Content, FullContent, OrianeMetadata } from "./client";

type FullMedia = FullContent["media"][number];
export type OrianeRow = Pick<Content, "id" | "platform" | "platformId" | "format" | "profileHandle" | "profileDisplayName" | "title" | "caption" | "thumbnailMediaUrl" | "publishedAt" | "viewsCount"> & {
  locationName?: FullContent["locationName"];
  media: (Pick<FullMedia, "caption"> & Partial<Pick<FullMedia, "frames" | "onScreenText" | "transcript" | "transcriptChunks">>)[];
};
export type Snapshot = { metadata: OrianeMetadata; data: { results: OrianeRow[] } };
export type Source = { row: OrianeRow; provenance: ContentProvenance };

export function publicRow(row: Content | FullContent): OrianeRow {
  const { id, platform, platformId, format, profileHandle, profileDisplayName, title, caption, thumbnailMediaUrl, publishedAt, viewsCount } = row;
  return {
    id, platform, platformId, format, profileHandle, profileDisplayName, title, caption, thumbnailMediaUrl, publishedAt, viewsCount,
    locationName: "locationName" in row ? row.locationName : undefined,
    media: row.media.map((media) => ({
      caption: media.caption,
      ...("frames" in media ? {
        frames: media.frames, onScreenText: media.onScreenText, transcript: media.transcript, transcriptChunks: media.transcriptChunks,
      } : "transcript" in media ? {
        onScreenText: media.onScreenText as FullMedia["onScreenText"], transcript: media.transcript as FullMedia["transcript"],
      } : {}),
    })),
  };
}

export function excerpt(text: string | null | undefined, limit = 240) {
  const cleaned = text?.trim().replace(/\s+/g, " ");
  return cleaned ? cleaned.length > limit ? cleaned.slice(0, limit - 1).trimEnd() + "…" : cleaned : null;
}

function https(value: string | null | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function toSocialContent({ row, provenance }: Source): SocialContent | null {
  const handle = row.profileHandle?.replace(/^@/, "").trim();
  if (!row.id || !handle || row.format !== "video" || !row.publishedAt || !Number.isFinite(Date.parse(row.publishedAt))
    || row.viewsCount === null || !Number.isSafeInteger(row.viewsCount) || row.viewsCount < 0) return null;
  let originalUrl: string;
  let embedUrl: string;
  if (row.platform === "youtube" && /^[\w-]{11}$/.test(row.platformId)) {
    originalUrl = `https://www.youtube.com/watch?v=${row.platformId}`;
    embedUrl = `https://www.youtube-nocookie.com/embed/${row.platformId}`;
  } else if (row.platform === "tiktok" && /^\d{15,24}$/.test(row.platformId) && /^[\w.]+$/.test(handle)) {
    originalUrl = `https://www.tiktok.com/@${handle}/video/${row.platformId}`;
    embedUrl = `https://www.tiktok.com/player/v1/${row.platformId}?description=0&music_info=0&autoplay=0`;
  } else {
    return null;
  }

  const frames = row.media.flatMap((media) => (media.frames ?? []).flatMap((frame) => {
    const url = https(frame.url);
    if (!url || !Number.isFinite(frame.timestampSeconds) || frame.timestampSeconds < 0) return [];
    const ocrExcerpt = excerpt(frame.onScreenTextRegions?.map((region) => region.text).join(" "), 140);
    return [{ url, timestampSeconds: frame.timestampSeconds, ...(ocrExcerpt ? { ocrExcerpt } : {}) }];
  }));
  const frameCount = Math.min(frames.length, 8);

  return {
    id: row.id, platform: row.platform, creator: { handle, displayName: row.profileDisplayName || null }, publishedAt: row.publishedAt,
    viewsCount: row.viewsCount, thumbnailUrl: https(row.thumbnailMediaUrl),
    frames: Array.from({ length: frameCount }, (_, index) => frames[Math.floor(index * frames.length / frameCount)]),
    captionExcerpt: excerpt(row.caption) ?? excerpt(row.media.find((media) => media.caption)?.caption) ?? excerpt(row.title),
    transcriptExcerpt: excerpt(row.media.find((media) => media.transcript)?.transcript),
    ocrExcerpt: excerpt(row.media.flatMap((media) => media.onScreenText ?? []).join(" ")),
    originalUrl, embedUrl, provenance,
  };
}
