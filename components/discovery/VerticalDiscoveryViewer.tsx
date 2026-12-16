"use client";

import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookmarkSimple, Compass, DotsThree, Heart,
  ListChecks, Play, Shuffle, SlidersHorizontal, Sparkle, ThumbsDown, WarningCircle, X,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ContentAnalysis, DiscoveryPlan, DiscoveryStage, ReactionType, SocialContent } from "@/lib/contracts";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { Overlay } from "@/components/onboarding/Overlay";
import { ContentAttribution, webUrl } from "./ContentAttribution";
import { ContentPreview } from "./ContentPreview";
import { DiscoveryProgress } from "./DiscoveryProgress";
import { ReelEmbed, reelEmbedUrl } from "./ReelEmbed";

const actions = [
  { type: "love", label: "Love it", caption: "Love", Icon: Heart },
  { type: "not_my_vibe", label: "Not my vibe", caption: "Less", Icon: ThumbsDown },
  { type: "save", label: "Save", caption: "Save", Icon: BookmarkSimple },
  { type: "reality_check", label: "Reality Check", caption: "Check", Icon: WarningCircle },
] as const;

const secondary = [
  { type: "more_like_this", label: "More like this", Icon: Sparkle },
  { type: "alternatives", label: "Perspectives", Icon: Shuffle },
  { type: "refine", label: "Refine", Icon: SlidersHorizontal },
] as const;

function timeLabel(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function ReelSheet({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  return <Overlay drawer headingId="reel-sheet-heading" close={close}>
    <div className="stack">
      <div className="row spread">
        <h2 id="reel-sheet-heading" className="section-heading">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={18} /></button>
      </div>
      {children}
    </div>
  </Overlay>;
}

function VideoPost({ content, active, warm, paused, saved, why, reaction, projectActions }: {
  content: SocialContent; active: boolean; warm: boolean; paused: boolean; saved: boolean;
  why?: ContentAnalysis; reaction: (type: ReactionType, contentId: string) => void;
  projectActions: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const [preloaded, setPreloaded] = useState(false);
  const [playOverride, setPlayOverride] = useState<boolean>();
  const [sheet, setSheet] = useState<"actions" | "caption" | null>(null);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  const frame = selectedFrame === null ? undefined : content.frames[selectedFrame];
  const original = webUrl(content.originalUrl);
  const play = playOverride ?? !reduceMotion;
  const embed = reelEmbedUrl(content);

  if (warm && embed && !preloaded) setPreloaded(true);

  return (
    <article className="reel-slide" data-reel-active={active} aria-hidden={!active} inert={!active}>
      <div className="reel-media">
        {warm && <ContentPreview content={content} preferred={frame?.url} alt={frame ? `Video frame at ${timeLabel(frame.timestampSeconds)}` : ""}
          eager sizes="(min-width:900px) 400px, 100vw" />}
        {embed && (warm || preloaded) && <ReelEmbed key={embed} content={content} source={embed}
          active={active && play && !sheet && !paused && !frame} />}
      </div>
      {active && <>
        <div className="reel-shade" aria-hidden="true" />
          <div className="reel-rail" role="group" aria-label="Post actions">
            {actions.map(({ type, label, caption, Icon }) => (
              <motion.button type="button" key={type} aria-label={type === "save" && saved ? "Saved" : label}
                aria-pressed={type === "save" ? saved : undefined} whileTap={reduceMotion ? undefined : { scale: .9 }}
                onClick={() => reaction(type, content.id)}>
                <span className="reel-rail-icon"><Icon weight={type === "save" && saved ? "fill" : "regular"} size={23} aria-hidden="true" /></span>
                <span>{type === "save" && saved ? "Saved" : caption}</span>
              </motion.button>
            ))}
            {original && <a aria-label="Open original" href={original} target="_blank" rel="noreferrer">
              <span className="reel-rail-icon"><ArrowUpRight size={23} aria-hidden="true" /></span>Open
            </a>}
            <button type="button" aria-label="More post actions" aria-haspopup="dialog" onClick={() => setSheet("actions")}>
              <span className="reel-rail-icon"><DotsThree weight="bold" size={26} aria-hidden="true" /></span>More
            </button>
          </div>
          <div className="reel-attribution">
            <ContentAttribution content={content} reel />
            {content.captionExcerpt && <div>
              <p className="caption-clamp">{content.captionExcerpt}</p>
              <button type="button" className="reel-caption-more" aria-label="Read more of the caption" aria-haspopup="dialog" onClick={() => setSheet("caption")}>more</button>
            </div>}
            <p className="reel-reason"><Sparkle weight="fill" size={13} aria-hidden="true" /> <span>Why this matches: {why?.reason || "Match analysis unavailable"}</span></p>
            {frame && <button type="button" className="reel-caption-more" onClick={() => setSelectedFrame(null)}>Clear source frame · {timeLabel(frame.timestampSeconds)}</button>}
          </div>
        {sheet === "caption" && <ReelSheet title="Caption" close={() => setSheet(null)}><p>{content.captionExcerpt}</p></ReelSheet>}
        {sheet === "actions" && <ReelSheet title="Post & project" close={() => setSheet(null)}>
          <div className="row">
            {secondary.map(({ type, label, Icon }) => <button key={type} type="button" className="pill"
              onClick={() => { setSheet(null); reaction(type, content.id); }}><Icon size={17} /> {label}</button>)}
            {embed && <button type="button" className="pill" onClick={() => { setPlayOverride(!play); setSelectedFrame(null); setSheet(null); }}>
              <Play size={17} /> {play ? "Keep poster visible" : "Enable muted playback"}
            </button>}
            {projectActions}
          </div>
          <PostEvidence content={content} why={why} frame={frame} selectFrame={(index) => {
            setSelectedFrame(selectedFrame === index ? null : index);
            setSheet(null);
          }} />
        </ReelSheet>}
      </>}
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

function Reel({ content, analysis, savedIds, enabled, paused, onReaction, progress, notice, projectActions, openOutcome }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; enabled: boolean;
  onReaction: (type: ReactionType, contentId: string) => void; progress: ReactNode; notice?: string;
  paused: boolean; projectActions: ReactNode; openOutcome: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [showPlan, setShowPlan] = useState(false);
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
  function move(direction: number) {
    const next = Math.max(0, Math.min(current + direction, content.length - 1));
    const node = scroller.current;
    if (!node || next === current) return;
    node.scrollTo({ top: node.clientHeight * next, behavior: "instant" });
    setIndex(next);
  }
  return <>
    <div className="reel-scroll" ref={scroller} tabIndex={0} aria-label="Posts; use arrow keys to change post"
      onScroll={(event) => {
        const node = event.currentTarget;
        if (node.clientHeight) setIndex(Math.round(node.scrollTop / node.clientHeight));
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented || (event.target as HTMLElement).closest("dialog")
          || !["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key)) return;
        event.preventDefault();
        move(event.key === "ArrowDown" || event.key === "PageDown" ? 1 : -1);
      }}>
      {content.map((post, position) => <VideoPost key={post.id} content={post} active={enabled && position === current}
        warm={position >= current - 1 && position <= current + 2} paused={paused || showPlan} projectActions={projectActions}
        saved={savedIds.includes(post.id)} why={analysis.find(({ contentId }) => contentId === post.id)} reaction={onReaction} />)}
    </div>
    <div className="reel-chrome">
      <div className="reel-top">
        {progress ? <button type="button" className="pill" aria-haspopup="dialog" onClick={() => setShowPlan(true)}>
          <ListChecks size={15} /> How discovery worked
        </button> : <span />}
        <button type="button" className="pill" onClick={openOutcome}>Outcome</button>
        <span className="reel-count" role="status" aria-label="Post position">{current + 1}/{content.length}</span>
      </div>
      <div className="reel-progress" aria-hidden="true"><span style={{ width: `${(current + 1) / content.length * 100}%` }} /></div>
      {notice && <p className="reel-notice" role="status">{notice}</p>}
    </div>
    {progress && showPlan && <ReelSheet title="How discovery worked" close={() => setShowPlan(false)}>{progress}</ReelSheet>}
  </>;
}

export function VerticalDiscoveryViewer({ content, analysis, savedIds, error, feedback, retry, edit, onReaction, plan, stages, enabled = true,
  paused, notice, projectActions, openOutcome }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; error?: string;
  feedback: { text: string } | null; retry: () => void; edit: () => void;
  onReaction: (type: ReactionType, contentId: string) => void;
  plan?: DiscoveryPlan | null; stages?: DiscoveryStage[]; enabled?: boolean;
  paused: boolean; notice?: string; projectActions: ReactNode; openOutcome: () => void;
}) {
  const [dismissed, setDismissed] = useState<typeof feedback>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setDismissed(feedback), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);
  const hasPosts = content.length > 0 && !error;
  const progress = plan && <DiscoveryProgress plan={plan} pending={false} stages={stages} />;
  return (
    <section className="stack reel-section" data-full-bleed={hasPosts} aria-label="Discovery results">
      {!hasPosts ? <>
        {notice && <p className="panel discovery-notice" role="status">{notice}</p>}
        <div className="panel empty-state stack">
          <Compass size={36} className="accent-text" />
          <h2 className="section-heading">{error ? "Discovery couldn’t finish." : "No matches this time."}</h2>
          <p className="muted" role={error ? "alert" : undefined}>{error ?? "No real posts matched this search. Try loosening a preference or running it again."}</p>
          <div className="row">
            <button type="button" className="pill" onClick={edit}><ArrowLeft size={17} /> Edit preferences</button>
            <button type="button" className="pill primary" onClick={retry}>Retry <ArrowRight size={17} /></button>
          </div>
        </div>
        {progress && <details className="executed-plan"><summary>See the discovery plan</summary>{progress}</details>}
      </> : <Reel content={content} analysis={analysis} savedIds={savedIds} enabled={enabled} paused={paused} onReaction={onReaction}
        progress={progress} notice={notice} projectActions={<>
          <button type="button" className="pill" onClick={edit}><SlidersHorizontal size={17} /> Edit preferences</button>
          {projectActions}
        </>} openOutcome={openOutcome} />}
      <div role="status">{feedback && feedback !== dismissed && <p className="feedback-toast">{feedback.text}</p>}</div>
    </section>
  );
}
