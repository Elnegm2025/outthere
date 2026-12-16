"use client";

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookmarkSimple, Compass, Heart,
  Play, Shuffle, SlidersHorizontal, Sparkle, ThumbsDown, WarningCircle,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ContentAnalysis, DiscoveryPlan, DiscoveryStage, ReactionType, SocialContent, SocialPlatform } from "@/lib/contracts";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { ContentAttribution, creatorLabel, webUrl } from "./ContentAttribution";
import { ContentPreview } from "./ContentPreview";
import { DiscoveryProgress } from "./DiscoveryProgress";

const actions = [
  { type: "love", label: "Love it", caption: "Love", Icon: Heart },
  { type: "not_my_vibe", label: "Not my vibe", caption: "Less", Icon: ThumbsDown },
  { type: "more_like_this", label: "More like this", caption: "More", Icon: Sparkle },
  { type: "alternatives", label: "Perspectives", caption: "Alternatives", Icon: Shuffle },
  { type: "save", label: "Save", caption: "Save", Icon: BookmarkSimple },
  { type: "reality_check", label: "Reality Check", caption: "Check", Icon: WarningCircle },
  { type: "refine", label: "Refine", caption: "Refine", Icon: SlidersHorizontal },
] as const;
const embedHosts: Record<SocialPlatform, string[]> = {
  instagram: ["instagram.com", "www.instagram.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  youtube: ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com"],
};

function timeLabel(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function platformEmbed(content: SocialContent) {
  const source = webUrl(content.embedUrl);
  if (!source) return null;
  const url = new URL(source);
  if (!embedHosts[content.platform].includes(url.hostname)) return null;
  if (content.platform === "youtube") url.searchParams.set("enablejsapi", "1");
  return url.href;
}

function VideoPost({ content, active, warm, saved, why, reaction }: {
  content: SocialContent; active: boolean; warm: boolean; saved: boolean;
  why?: ContentAnalysis; reaction: (type: ReactionType, contentId: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [opened, setOpened] = useState(false);
  const [showEmbed, setShowEmbed] = useState(false);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const frame = selectedFrame === null ? undefined : content.frames[selectedFrame];
  const embed = platformEmbed(content);
  const immersive = active && showEmbed && !!embed;
  const keepPlayer = content.platform !== "instagram";

  useEffect(() => {
    if (!embed || immersive) return;
    const origin = new URL(embed).origin;
    const pause = content.platform === "tiktok" ? { "x-tiktok-player": true, type: "pause" }
      : content.platform === "youtube" ? JSON.stringify({ event: "command", func: "pauseVideo", args: [] }) : null;
    if (pause) iframe.current?.contentWindow?.postMessage(pause, origin);
  }, [content.platform, embed, immersive]);

  return (
    <article className="reel-slide" data-reel-active={active} aria-hidden={!active} inert={!active}>
      <div className="reel-media">
        {warm && <ContentPreview content={content} preferred={frame?.url} alt={frame ? `Video frame at ${timeLabel(frame.timestampSeconds)}` : ""}
          eager sizes="(min-width:900px) 400px, 100vw" />}
        {embed && opened && (keepPlayer || immersive) && <iframe
          ref={iframe} hidden={!immersive} src={embed} title={`${content.platform} post by ${creatorLabel(content)}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
      </div>
      {active && <>
        <div className="reel-shade" aria-hidden="true" hidden={immersive} />
        {embed && <motion.button type="button" className="pill reel-play" data-playing={immersive}
          whileTap={reduceMotion ? undefined : { scale: .96 }}
          onClick={() => { setSelectedFrame(null); setOpened(true); setShowEmbed(!immersive); }}>
          {immersive ? "Back to preview" : <><Play weight="fill" size={16} /> Play original embed</>}
        </motion.button>}
        {!immersive && <>
          <div className="reel-rail" role="group" aria-label="Post actions">
            {actions.map(({ type, label, caption, Icon }) => (
              <motion.button type="button" key={type} aria-label={type === "save" && saved ? "Saved" : label}
                aria-pressed={type === "save" ? saved : undefined} whileTap={reduceMotion ? undefined : { scale: .9 }}
                onClick={() => reaction(type, content.id)}>
                <span className="reel-rail-icon"><Icon weight={type === "save" && saved ? "fill" : "regular"} size={18} aria-hidden="true" /></span>
                <span>{type === "save" && saved ? "Saved" : caption}</span>
              </motion.button>
            ))}
          </div>
          <div className="reel-attribution">
            <ContentAttribution content={content} />
            {content.captionExcerpt && <p className="caption-clamp">{content.captionExcerpt}</p>}
            <p className="reel-reason"><Sparkle weight="fill" size={13} aria-hidden="true" /> <span>Why this matches: {why?.reason || "Match analysis unavailable"}</span></p>
          </div>
        </>}
        {immersive && <div className="reel-source"><ContentAttribution content={content} /></div>}
      </>}
      {active && frame && <span className="reel-frame-time">Source frame · {timeLabel(frame.timestampSeconds)}</span>}
      {active && <PostEvidence content={content} why={why} frame={frame} selectFrame={(index) => {
        setShowEmbed(false);
        setSelectedFrame(selectedFrame === index ? null : index);
      }} />}
    </article>
  );
}

function PostEvidence({ content, why, frame, selectFrame }: {
  content: SocialContent; why?: ContentAnalysis; frame?: SocialContent["frames"][number]; selectFrame: (index: number) => void;
}) {
  return (
    <details className="reel-evidence">
      <summary>Evidence &amp; provenance</summary>
      <div className="stack">
        <p>{why?.reason || "Match analysis is unavailable for this post."}</p>
        {!!why?.tags.length && <div className="row">{why.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</div>}
        <dl className="stack">
          <div><dt>Provider</dt><dd>Oriane · {content.provenance.mode === "cache" ? "Cached result" : "Live result"}</dd></div>
          <div><dt>Request</dt><dd>{content.provenance.requestId}</dd></div>
          <div><dt>Retrieved</dt><dd>{content.provenance.retrievedAt}</dd></div>
          {content.transcriptExcerpt && <div><dt>Transcript excerpt</dt><dd>{content.transcriptExcerpt}</dd></div>}
          {content.ocrExcerpt && <div><dt>On-screen text</dt><dd>{content.ocrExcerpt}</dd></div>}
        </dl>
        {content.frames.length > 0 && <div className="stack">
          <h3 className="eyebrow">Frames from the source</h3>
          <div className="frame-strip">
            {content.frames.map((item, index) => {
              const url = webUrl(item.url);
              return <button type="button" key={index} aria-pressed={frame === item} onClick={() => selectFrame(index)}>
                <span className="frame-thumb">{url && <Image src={url} alt="" fill unoptimized sizes="96px" />}</span>
                <span>{timeLabel(item.timestampSeconds)}</span>
              </button>;
            })}
          </div>
          {frame && <p>{frame.ocrExcerpt || `No on-screen text available at ${timeLabel(frame.timestampSeconds)}.`}</p>}
        </div>}
      </div>
    </details>
  );
}

function Reel({ content, analysis, savedIds, enabled, onReaction, progress }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; enabled: boolean;
  onReaction: (type: ReactionType, contentId: string) => void; progress: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const current = Math.min(index, content.length - 1);
  const reelOrder = JSON.stringify(content.map(({ id }) => id));
  const previousOrder = useRef(reelOrder);
  useLayoutEffect(() => {
    if (previousOrder.current === reelOrder) return;
    previousOrder.current = reelOrder;
    const node = scroller.current;
    if (node && node.clientHeight) node.scrollTo({ top: node.clientHeight * current, behavior: "instant" });
  }, [current, reelOrder]);
  const warmedOrigins = new Set(content.slice(current + 1, current + 3).flatMap((post) => {
    const embed = platformEmbed(post);
    return embed ? [new URL(embed).origin] : [];
  }));
  function move(direction: number) {
    const next = Math.max(0, Math.min(current + direction, content.length - 1));
    const node = scroller.current;
    if (!node || next === current) return;
    node.scrollTo({ top: node.clientHeight * next, behavior: "instant" });
    setIndex(next);
  }
  return <>
    {enabled && [...warmedOrigins].map((origin) => <link key={origin} rel="preconnect" href={origin} />)}
    <div className="reel-scroll" ref={scroller} tabIndex={0} aria-label="Posts; use arrow keys to change post"
      onScroll={(event) => {
        const node = event.currentTarget;
        if (node.clientHeight) setIndex(Math.round(node.scrollTop / node.clientHeight));
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || !["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key)) return;
        event.preventDefault();
        move(event.key === "ArrowDown" || event.key === "PageDown" ? 1 : -1);
      }}>
      {content.map((post, position) => <VideoPost key={post.id} content={post} active={enabled && position === current}
        warm={position >= current - 1 && position <= current + 2}
        saved={savedIds.includes(post.id)} why={analysis.find(({ contentId }) => contentId === post.id)} reaction={onReaction} />)}
    </div>
    <div className="row spread reel-controls">
      <button type="button" className="pill" disabled={current === 0} onClick={() => move(-1)}><ArrowUp size={15} /> Previous</button>
      <span className="eyebrow" role="status">{current + 1} / {content.length}</span>
      <button type="button" className="pill" disabled={current >= content.length - 1} onClick={() => move(1)}>Next <ArrowDown size={15} /></button>
    </div>
    {progress}
  </>;
}

export function VerticalDiscoveryViewer({ content, analysis, savedIds, error, feedback, retry, edit, onReaction, plan, stages, enabled = true }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; error?: string;
  feedback: { text: string } | null; retry: () => void; edit: () => void;
  onReaction: (type: ReactionType, contentId: string) => void;
  plan?: DiscoveryPlan | null; stages?: DiscoveryStage[]; enabled?: boolean;
}) {
  const [dismissed, setDismissed] = useState<typeof feedback>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setDismissed(feedback), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const hasPosts = content.length > 0 && !error;
  const progress = plan && (
    <details className="executed-plan">
      <summary>{hasPosts && stages?.length ? "How discovery worked" : "See the discovery plan"}</summary>
      <DiscoveryProgress plan={plan} pending={false} stages={stages} />
    </details>
  );
  return (
    <section className="stack reel-section" aria-label="Discovery results">
      {!hasPosts ? <>
        <div className="panel empty-state stack">
          <Compass size={36} className="accent-text" />
          <h2 className="section-heading">{error ? "Discovery couldn’t finish." : "No matches this time."}</h2>
          <p className="muted" role={error ? "alert" : undefined}>{error ?? "No real posts matched this search. Try loosening a preference or running it again."}</p>
          <div className="row">
            <button type="button" className="pill" onClick={edit}><ArrowLeft size={17} /> Edit preferences</button>
            <button type="button" className="pill primary" onClick={retry}>Retry <ArrowRight size={17} /></button>
          </div>
        </div>
        {progress}
      </> : <Reel content={content} analysis={analysis} savedIds={savedIds} enabled={enabled} onReaction={onReaction} progress={progress} />}
      <div role="status">{feedback && feedback !== dismissed && <p className="feedback-toast">{feedback.text}</p>}</div>
    </section>
  );
}
