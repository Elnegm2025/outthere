import { ArrowUpRight, FilmSlate } from "@phosphor-icons/react";
import Image from "next/image";
import type { SocialContent } from "@/lib/contracts";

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

export function ContentCard({ content }: { content: SocialContent }) {
  const thumb = webUrl(content.thumbnailUrl) ?? webUrl(content.frames[0]?.url);
  const original = webUrl(content.originalUrl);
  return (
    <article className="source-card">
      <div className="source-thumbnail">
        {thumb ? <Image src={thumb} alt="" fill unoptimized sizes="(max-width: 48rem) 45vw, 280px" />
          : <FilmSlate size={28} aria-label="Preview unavailable" />}
      </div>
      <div className="source-info stack">
        <div className="row"><span className="tag">{content.platform}</span><span className="tag">{content.provenance.mode === "live" ? "Live" : "Cached"}</span></div>
        <strong>{creatorLabel(content)}</strong>
        {content.captionExcerpt && <p className="muted caption-clamp">{content.captionExcerpt}</p>}
        {original && <a className="row" href={original} target="_blank" rel="noreferrer">Open original <ArrowUpRight size={15} /></a>}
      </div>
    </article>
  );
}
