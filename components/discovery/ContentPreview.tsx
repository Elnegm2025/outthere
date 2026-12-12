"use client";

import { FilmSlate } from "@phosphor-icons/react";
import Image from "next/image";
import { useState } from "react";
import type { SocialContent } from "@/lib/contracts";
import { webUrl } from "./ContentAttribution";

function PreviewImage({ sources, sizes, eager, alt }: { sources: string[]; sizes: string; eager?: boolean; alt: string }) {
  const [index, setIndex] = useState(0);
  const source = sources[index];
  return source ? <Image key={source} src={source} alt={index === 0 ? alt : ""} fill unoptimized sizes={sizes}
    loading={eager ? "eager" : "lazy"} onError={() => setIndex((previous) => previous + 1)} />
    : <span className="media-missing"><FilmSlate size={26} aria-hidden="true" /> Preview unavailable</span>;
}

export function ContentPreview({ content, preferred, alt = "", eager, sizes }: {
  content: SocialContent; preferred?: string; alt?: string; eager?: boolean; sizes: string;
}) {
  const sources = [...new Set([preferred, content.thumbnailUrl, ...content.frames.map((frame) => frame.url)].flatMap((url) => {
    const source = webUrl(url);
    return source ? [source] : [];
  }))];
  return <PreviewImage key={JSON.stringify(sources)} sources={sources} sizes={sizes} eager={eager} alt={alt} />;
}
