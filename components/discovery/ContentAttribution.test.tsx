import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SocialContent } from "@/lib/contracts";
import { ContentAttribution } from "./ContentAttribution";

const post: SocialContent = {
  id: "post", platform: "tiktok", creator: { handle: "@example", displayName: "Display Name" },
  publishedAt: "2026-01-01T23:30:00Z", viewsCount: 12500, thumbnailUrl: null, frames: [],
  captionExcerpt: null, transcriptExcerpt: null, ocrExcerpt: null,
  originalUrl: "https://www.tiktok.com/@example/video/123", embedUrl: null,
  provenance: { provider: "oriane", requestId: "r1", mode: "live", retrievedAt: "2026-01-02" },
};

describe("social content attribution", () => {
  it("renders creator, platform, source mode, views, publication date, and original link", () => {
    const markup = renderToStaticMarkup(<ContentAttribution content={post} />);
    for (const label of ["@example", "Display Name", "tiktok", "Live", "12.5K views", "Jan 1, 2026", "Open original"]) {
      expect(markup).toContain(label);
    }
    expect(markup).toContain(`href="${post.originalUrl}"`);
    expect(markup).toContain(`<time dateTime="${post.publishedAt}"`);
  });

  it("shows cached provenance and preserves a real zero view count with display-name-only attribution", () => {
    const markup = renderToStaticMarkup(<ContentAttribution content={{
      ...post, creator: { handle: "", displayName: "Name only" }, viewsCount: 0, provenance: { ...post.provenance, mode: "cache" },
      originalUrl: null,
    }} />);
    expect(markup).toContain("Name only");
    expect(markup).toContain("Cached");
    expect(markup).toContain("0 views");
    expect(markup).toContain("Source link unavailable");
  });

  it("does not fabricate missing metadata or link to an unsafe origin", () => {
    const markup = renderToStaticMarkup(<ContentAttribution content={{
      ...post, publishedAt: "", creator: { handle: "", displayName: null }, viewsCount: Number.NaN, originalUrl: "javascript:alert(1)",
    }} />);
    expect(markup).toContain("Creator unavailable");
    expect(markup).toContain("Views unavailable");
    expect(markup).toContain("Publication date unavailable");
    expect(markup).not.toContain("href=");
  });
});
