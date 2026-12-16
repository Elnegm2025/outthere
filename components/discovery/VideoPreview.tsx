"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SocialContent } from "@/lib/contracts";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { ReelEmbed, reelEmbedUrl } from "./ReelEmbed";

export function VideoPreview({ post, poster, enabled = true, portrait = post.platform === "tiktok" }: {
  post: Pick<SocialContent, "embedUrl" | "platform">; poster: ReactNode; enabled?: boolean; portrait?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const source = enabled && !reduced ? reelEmbedUrl(post, true) : null;

  useEffect(() => {
    const element = ref.current;
    if (!element || !source) return;
    let intersecting = false;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.intersectionRatio >= 0.55;
      update();
    }, { threshold: 0.55 });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [source]);

  return <span ref={ref} className="video-preview" data-video-platform={post.platform} data-portrait={portrait}>
    {poster}
    {source && visible && <ReelEmbed key={source} platform={post.platform} source={source} active title="Muted video preview" />}
  </span>;
}
