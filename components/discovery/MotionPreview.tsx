"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "@/components/lib/useReducedMotion";

export type PreviewFrame = { url: string; credit?: string };

export function MotionPreview({ frames, sizes, fallback, enabled = true, loop = false }: {
  frames: PreviewFrame[]; sizes: string; fallback: ReactNode; enabled?: boolean; loop?: boolean;
}) {
  const view = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [active, setActive] = useState<string>();
  const [first, ...next] = frames;

  useEffect(() => {
    const element = view.current;
    if (!element || !enabled || reduced || !("IntersectionObserver" in window)) return;
    let intersecting = false;
    function update() {
      const playing = intersecting && !document.hidden;
      setVisible(playing);
      if (playing) setOpened(true);
    }
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.intersectionRatio >= 0.25;
      update();
    }, { threshold: 0.25 });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled, reduced]);

  const playing = enabled && !reduced && visible;
  const ready = frames.filter(({ url }, index) => index === 0 || loaded.includes(url)).map(({ url }) => url).join("\n");
  useEffect(() => {
    if (!playing || !ready) return;
    const urls = ready.split("\n");
    const index = Math.max(0, urls.indexOf(active ?? ""));
    if (urls.length < 2 || (!loop && index === urls.length - 1)) return;
    const timer = window.setTimeout(() => setActive(urls[(index + 1) % urls.length]), 1400);
    return () => window.clearTimeout(timer);
  }, [active, playing, ready, loop]);

  const layers = opened && !reduced ? next : [];
  return <span ref={view} className="motion-preview" data-moving={playing} data-loop={loop}>
    {fallback}
    {first?.credit && <small className="motion-credit">{first.credit}</small>}
    {layers.map(({ url, credit }) => <span key={url} className="motion-frame" data-active={active === url} aria-hidden="true">
      <Image src={url} alt="" fill unoptimized sizes={sizes} onLoad={() => setLoaded((previous) => [...previous, url])} />
      {credit && <small className="motion-credit">{credit}</small>}
    </span>)}
  </span>;
}
