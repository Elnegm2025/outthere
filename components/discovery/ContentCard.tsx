import type { SocialContent } from "@/lib/contracts";

import { ContentAttribution } from "./ContentAttribution";
import { ContentPreview } from "./ContentPreview";

export function ContentCard({ content }: { content: SocialContent }) {
  return (
    <article className="source-card">
      <div className="source-thumbnail">
        <ContentPreview content={content} sizes="(max-width: 48rem) 45vw, 280px" />
      </div>
      <div className="source-info stack">
        <ContentAttribution content={content} />
        {content.captionExcerpt && <p className="muted caption-clamp">{content.captionExcerpt}</p>}
      </div>
    </article>
  );
}
