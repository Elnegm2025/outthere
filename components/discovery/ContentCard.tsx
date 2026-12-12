import { FilmSlate } from "@phosphor-icons/react";
import Image from "next/image";
import type { SocialContent } from "@/lib/contracts";

import { ContentAttribution, webUrl } from "./ContentAttribution";

export function ContentCard({ content }: { content: SocialContent }) {
  const thumb = webUrl(content.thumbnailUrl) ?? webUrl(content.frames[0]?.url);
  return (
    <article className="source-card">
      <div className="source-thumbnail">
        {thumb ? <Image src={thumb} alt="" fill unoptimized sizes="(max-width: 48rem) 45vw, 280px" />
          : <FilmSlate size={28} aria-label="Preview unavailable" />}
      </div>
      <div className="source-info stack">
        <ContentAttribution content={content} />
        {content.captionExcerpt && <p className="muted caption-clamp">{content.captionExcerpt}</p>}
      </div>
    </article>
  );
}
