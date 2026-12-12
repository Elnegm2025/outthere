"use client";

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookmarkSimple, Compass,
  Heart, Play, Shuffle, SlidersHorizontal, Sparkle, ThumbsDown, WarningCircle,
} from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ContentAnalysis, DiscoveryPlan, DiscoveryStage, ReactionType, SocialContent, SocialPlatform } from "@/lib/contracts";
import { ContentAttribution, creatorLabel, webUrl } from "./ContentAttribution";
import { ContentPreview } from "./ContentPreview";
import { DiscoveryProgress } from "./DiscoveryProgress";

const actions = [
  { type: "love", label: "Love it", caption: "Love", Icon: Heart },
  { type: "not_my_vibe", label: "Not my vibe", caption: "Not my vibe", Icon: ThumbsDown },
  { type: "more_like_this", label: "More like this", caption: "More like this", Icon: Sparkle },
  { type: "alternatives", label: "Perspectives", caption: "Perspectives", Icon: Shuffle },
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
  return source && embedHosts[content.platform].includes(new URL(source).hostname) ? source : null;
}

function VideoPost({ content, index, total, saved, why, progress, reaction, move }: {
  content: SocialContent; index: number; total: number; saved: boolean;
  why?: ContentAnalysis; progress?: ReactNode;
  reaction: (type: ReactionType, contentId: string) => void; move: (direction: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const reduceMotion = useReducedMotion();
  const frame = selectedFrame === null ? undefined : content.frames[selectedFrame];
  const embed = platformEmbed(content);
  const handle = creatorLabel(content);
  const showingEmbed = playing && !!embed;
  return (
    <div className="discovery-layout" data-playing={showingEmbed}>
      <div className="viewer-layout">
        <motion.div className="vertical-player" data-playing={showingEmbed}
          initial={reduceMotion ? false : { opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 280, damping: 28 }}
          onPointerDown={(event) => {
            if (event.pointerType !== "touch" || showingEmbed || (event.target instanceof Element && event.target.closest("button,a"))) return;
            swipe.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { swipe.current = null; }}
          onPointerUp={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (!start) return;
            const dx = event.clientX - start.x;
            if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.4) return;
            if (dx < 0 && index + 1 < total) move(1);
            if (dx > 0 && index > 0) move(-1);
          }}>
          {showingEmbed ? <iframe
            src={embed} title={`${content.platform} post by ${handle}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
          /> : <>
            <ContentPreview content={content} preferred={frame?.url} alt={frame ? `Video frame at ${timeLabel(frame.timestampSeconds)}` : ""}
              eager sizes="(max-width: 48rem) 100vw, 410px" />
            {embed && <button type="button" className="pill play-button" onClick={() => { setSelectedFrame(null); setPlaying(true); }}><Play weight="fill" size={18} /> Play original embed</button>}
          </>}
        </motion.div>
        <div className="reaction-rail" role="group" aria-label="React to this post" data-playing={showingEmbed}>
          {actions.map(({ type, label, caption, Icon }) => (
            <button type="button" key={type} aria-label={label} onClick={() => reaction(type, content.id)}>
              <span className="icon-button"><Icon size={19} aria-hidden="true" /></span>
              <span className="reaction-label">{caption}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="viewer-attribution" data-playing={showingEmbed}>
        {showingEmbed && <div><button type="button" className="pill" onClick={() => setPlaying(false)}>Back to preview</button></div>}
        <ContentAttribution content={content} />
        {content.captionExcerpt && <p className="caption-clamp">{content.captionExcerpt}</p>}
      </div>
      <div className="row viewer-actions" role="group" aria-label="Post actions">
        <button type="button" className="pill" aria-pressed={saved} onClick={() => reaction("save", content.id)}>
          <BookmarkSimple size={17} weight={saved ? "fill" : "regular"} /> {saved ? "Saved" : "Save"}
        </button>
        <button type="button" className="pill" onClick={() => reaction("reality_check", content.id)}><WarningCircle size={17} /> Reality Check</button>
        <button type="button" className="pill" onClick={() => reaction("refine", content.id)}><SlidersHorizontal size={17} /> Refine</button>
      </div>
      <div className="viewer-context stack">
        <div className="match-reason stack">
          <h2 className="section-heading">Why this matches</h2>
          <p className="muted">{why?.reason || "Match analysis is unavailable for this post."}</p>
          {!!why?.tags.length && <div className="row">{why.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</div>}
        </div>
        <details className="post-evidence">
          <summary>Evidence &amp; provenance</summary>
          <dl className="stack">
            <div><dt>Provider</dt><dd>Oriane · {content.provenance.mode === "cache" ? "Cached result" : "Live result"}</dd></div>
            <div><dt>Request</dt><dd>{content.provenance.requestId}</dd></div>
            <div><dt>Retrieved</dt><dd>{content.provenance.retrievedAt}</dd></div>
            {content.transcriptExcerpt && <div><dt>Transcript excerpt</dt><dd>{content.transcriptExcerpt}</dd></div>}
            {content.ocrExcerpt && <div><dt>On-screen text</dt><dd>{content.ocrExcerpt}</dd></div>}
          </dl>
        </details>
        {progress}
        {content.frames.length > 0 && (
          <div className="stack">
            <h3 className="eyebrow">Frames from the source</h3>
            <div className="frame-strip">
              {content.frames.map((item, frameIndex) => {
                const url = webUrl(item.url);
                return (
                  <button key={frameIndex} type="button" aria-pressed={selectedFrame === frameIndex}
                    onClick={() => { setPlaying(false); setSelectedFrame(selectedFrame === frameIndex ? null : frameIndex); }}>
                    <span className="frame-thumb">{url && <Image src={url} alt="" fill unoptimized sizes="96px" />}</span>
                    <span>{timeLabel(item.timestampSeconds)}</span>
                  </button>
                );
              })}
            </div>
            {frame && <p className="muted">{frame.ocrExcerpt ? `On-screen text at ${timeLabel(frame.timestampSeconds)}: ${frame.ocrExcerpt}` : `No on-screen text available at ${timeLabel(frame.timestampSeconds)}.`}</p>}
          </div>
        )}
        <div className="row spread viewer-pager">
          <button type="button" className="pill" disabled={index === 0} onClick={() => move(-1)}><ArrowUp size={17} /> Previous</button>
          <span className="eyebrow" role="status">{index + 1} / {total}</span>
          <button type="button" className="pill" disabled={index >= total - 1} onClick={() => move(1)}>Next <ArrowDown size={17} /></button>
        </div>
      </div>
    </div>
  );
}

export function VerticalDiscoveryViewer({ content, analysis, savedIds, error, feedback, retry, edit, onReaction, plan, stages }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; error?: string;
  feedback: { text: string } | null; retry: () => void; edit: () => void;
  onReaction: (type: ReactionType, contentId: string) => void;
  plan?: DiscoveryPlan | null;
  stages?: DiscoveryStage[];
}) {
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState<typeof feedback>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const currentIndex = Math.min(index, content.length - 1);
  const current = content[currentIndex];
  const why = analysis.find((item) => item.contentId === current?.id);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setDismissed(feedback), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const progress = plan && (
    <details className="executed-plan" open={planOpen} onToggle={(event) => setPlanOpen(event.currentTarget.open)}>
      <summary>{current && stages?.length ? "How discovery worked" : "See the discovery plan"}</summary>
      <DiscoveryProgress plan={plan} pending={false} stages={stages} />
    </details>
  );

  return (
    <section className="stack" aria-label="Discovery results">
      {error || !current ? <>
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
      </> :
        <VideoPost key={current.id} content={current} index={currentIndex} total={content.length}
          saved={savedIds.includes(current.id)} why={why} progress={progress}
          reaction={onReaction} move={(direction) => setIndex(currentIndex + direction)} />}
      <div role="status">{feedback && feedback !== dismissed && <p className="feedback-toast">{feedback.text}</p>}</div>
    </section>
  );
}
