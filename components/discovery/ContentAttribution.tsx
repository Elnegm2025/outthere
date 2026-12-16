import { ArrowUpRight } from "@phosphor-icons/react";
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

export function ContentAttribution({ content, reel = false }: { content: SocialContent; reel?: boolean }) {
  const source = webUrl(content.originalUrl);
  const published = new Date(content.publishedAt);
  const views = content.viewsCount;
  return (
    <div className="content-attribution stack">
      {reel && <div className="row reel-creator">
        <span className="reel-avatar" aria-hidden="true">{creatorLabel(content).replace(/^@/, "").charAt(0).toUpperCase()}</span>
        <strong>{creatorLabel(content)}</strong>
        <span className="tag">{content.platform}</span>
      </div>}
      <div className="row">
        {!reel && <span className="tag">{content.platform}</span>}
        <span className="tag">{content.provenance.mode === "live" ? "Live" : "Cached"}</span>
      </div>
      {!reel && <p>
        <strong>{creatorLabel(content)}</strong>
        {content.creator.displayName && content.creator.handle && <> · {content.creator.displayName}</>}
      </p>}
      <p className="row muted">
        <span>{Number.isFinite(views) && views >= 0 ? `${viewCount.format(views)} views` : "Views unavailable"}</span>
        {Number.isFinite(published.getTime())
          ? <time dateTime={content.publishedAt}>{dateFormat.format(published)}</time>
          : <span>Publication date unavailable</span>}
      </p>
      {!reel && (source
        ? <a className="row" href={source} target="_blank" rel="noreferrer">Open original <ArrowUpRight size={15} /></a>
        : <p className="muted">Source link unavailable</p>)}
    </div>
  );
}
