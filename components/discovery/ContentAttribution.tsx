import { ArrowSquareOut } from "@phosphor-icons/react";
import type { SocialContent } from "@/lib/contracts";

const viewCount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function webUrl(url?: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

export function creatorLabel(content: SocialContent) {
  return content.creator.handle ? `@${content.creator.handle.replace(/^@/, "")}` : content.creator.displayName || "Creator unavailable";
}

const platformLabels = { tiktok: "TikTok", youtube: "YouTube", instagram: "Instagram" };

export function ContentAttribution({ content }: { content: SocialContent }) {
  const source = webUrl(content.originalUrl);
  const published = new Date(content.publishedAt);
  const views = content.viewsCount;
  const displayName = content.creator.displayName;
  return (
    <div className="content-attribution stack">
      <div className="row source-byline">
        <strong>{creatorLabel(content)}</strong>
        {displayName && content.creator.handle && displayName.toLowerCase() !== creatorLabel(content).slice(1).toLowerCase() && <span>{displayName}</span>}
        <span data-platform={content.platform}>{platformLabels[content.platform]}</span>
      </div>
      <p className="row muted">
        <span>{Number.isFinite(views) && views >= 0 ? `${viewCount.format(views)} views` : "Views unavailable"}</span>
        {Number.isFinite(published.getTime())
          ? <time dateTime={content.publishedAt}>{dateFormat.format(published)}</time>
          : <span>Publication date unavailable</span>}
      </p>
      <div className="row">
        {source ? <a className="source-link row" href={source} target="_blank" rel="noreferrer">Open original <ArrowSquareOut size={17} aria-hidden="true" /></a>
          : <p className="muted">Source link unavailable</p>}
        <span className="tag">{content.provenance.mode === "live" ? "Live" : "Cached"}</span>
      </div>
    </div>
  );
}
