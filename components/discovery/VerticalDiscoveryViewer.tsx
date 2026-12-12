"use client";

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BookmarkSimple, Compass,
  FilmSlate, Heart, Play, Shuffle, SlidersHorizontal, Sparkle, ThumbsDown, WarningCircle,
} from "@phosphor-icons/react";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { ContentAnalysis, ReactionType, SocialContent, SocialPlatform } from "@/lib/contracts";
import { creatorLabel, webUrl } from "./ContentCard";

const actions = [
  { type: "love", label: "Love it", Icon: Heart },
  { type: "not_my_vibe", label: "Not my vibe", Icon: ThumbsDown },
  { type: "more_like_this", label: "More like this", Icon: Sparkle },
  { type: "alternatives", label: "Find alternatives", Icon: Shuffle },
  { type: "reality_check", label: "Reality Check", Icon: WarningCircle },
  { type: "save", label: "Save", Icon: BookmarkSimple },
  { type: "refine", label: "Refine", Icon: SlidersHorizontal },
] as const;
const embedHosts: Record<SocialPlatform, string[]> = {
  instagram: ["instagram.com", "www.instagram.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  youtube: ["youtube.com", "www.youtube.com", "www.youtube-nocookie.com"],
};
const viewCount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function timeLabel(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function platformEmbed(content: SocialContent) {
  const source = webUrl(content.embedUrl);
  return source && embedHosts[content.platform].includes(new URL(source).hostname) ? source : null;
}

function VideoPost({ content, index, total, saved, reaction, move }: {
  content: SocialContent; index: number; total: number; saved: boolean;
  reaction: (type: ReactionType, contentId: string) => void; move: (direction: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null);
  const frame = selectedFrame === null ? undefined : content.frames[selectedFrame];
  const thumb = webUrl(frame?.url) ?? webUrl(content.thumbnailUrl) ?? webUrl(content.frames[0]?.url);
  const embed = platformEmbed(content);
  const original = webUrl(content.originalUrl);
  const timestamp = new Date(content.publishedAt);
  const handle = creatorLabel(content);
  return (
    <div className="stack">
      <div className="viewer-layout">
        <div className="vertical-player">
          {playing && embed ? <iframe
            src={embed} title={`${content.platform} post by ${handle}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
          /> : <>
            {thumb ? <Image src={thumb} alt={frame ? `Video frame at ${timeLabel(frame.timestampSeconds)}` : ""} fill unoptimized sizes="(max-width: 48rem) 80vw, 420px" />
              : <p className="media-missing stack"><FilmSlate size={31} /> Preview unavailable</p>}
            {embed && <button type="button" className="pill play-button" onClick={() => { setSelectedFrame(null); setPlaying(true); }}><Play weight="fill" size={18} /> Play original embed</button>}
          </>}
          {!(playing && embed) && (
            <div className="player-attribution">
              <div className="row"><span className="tag">{content.platform}</span><span className="tag">{content.provenance.mode === "live" ? "Live" : "Cached"}</span></div>
              <p><strong>{handle}</strong>{content.creator.displayName && content.creator.handle && <> · {content.creator.displayName}</>}</p>
              {content.captionExcerpt && <p className="caption-clamp">{content.captionExcerpt}</p>}
            </div>
          )}
        </div>
        <div className="reaction-rail" role="group" aria-label="React to this post">
          {actions.map(({ type, label, Icon }) => (
            <button type="button" key={type} aria-pressed={type === "save" ? saved : undefined} onClick={() => reaction(type, content.id)}>
              <span className="icon-button"><Icon size={19} weight={type === "save" && saved ? "fill" : "regular"} /></span>
              {type === "save" && saved ? "Saved" : label}
            </button>
          ))}
        </div>
      </div>
      <div className="row spread">
        <p className="row muted">
          {playing && <><strong>{handle}</strong><span className="tag">{content.platform}</span><span className="tag">{content.provenance.mode === "live" ? "Live" : "Cached"}</span></>}
          <span>{viewCount.format(content.viewsCount)} views</span>
          {Number.isFinite(timestamp.getTime()) && <time dateTime={content.publishedAt}>{dateFormat.format(timestamp)}</time>}
        </p>
        {original && <a href={original} target="_blank" rel="noreferrer" className="row">View original <ArrowUpRight size={16} /></a>}
      </div>
      {playing && content.captionExcerpt && <p className="muted">{content.captionExcerpt}</p>}
      {content.frames.length > 0 && (
        <div className="stack">
          <h3 className="eyebrow">Frames from the source</h3>
          <div className="frame-strip">
            {content.frames.map((item, frameIndex) => {
              const url = webUrl(item.url);
              return (
                <button key={frameIndex} type="button" aria-pressed={selectedFrame === frameIndex}
                  onClick={() => { setPlaying(false); setSelectedFrame(selectedFrame === frameIndex ? null : frameIndex); }}>
                  {url && <Image src={url} alt="" unoptimized width={96} height={62} />}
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
  );
}

export function VerticalDiscoveryViewer({ content, analysis, savedIds, error, feedback, retry, edit, onReaction }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; savedIds: string[]; error?: string;
  feedback: { text: string } | null; retry: () => void; edit: () => void;
  onReaction: (type: ReactionType, contentId: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState<typeof feedback>(null);
  const currentIndex = Math.min(index, content.length - 1);
  const current = content[currentIndex];
  const why = analysis.find((item) => item.contentId === current?.id);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setDismissed(feedback), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);

  return (
    <section className="stack" aria-label="Discovery results">
      {error || !current ? (
        <div className="panel empty-state stack">
          <Compass size={36} className="accent-text" />
          <h2 className="section-heading">{error ? "Discovery couldn’t finish." : "No matches this time."}</h2>
          <p className="muted" role={error ? "alert" : undefined}>{error ?? "No real posts matched this search. Try loosening a preference or running it again."}</p>
          <div className="row">
            <button type="button" className="pill" onClick={edit}><ArrowLeft size={17} /> Edit preferences</button>
            <button type="button" className="pill primary" onClick={retry}>Retry <ArrowRight size={17} /></button>
          </div>
        </div>
      ) : <>
        <VideoPost key={current.id} content={current} index={currentIndex} total={content.length}
          saved={savedIds.includes(current.id)} reaction={onReaction} move={(direction) => setIndex(currentIndex + direction)} />
        <div className="panel stack">
          <h2 className="section-heading">Why this matches</h2>
          <p className="muted">{why?.reason || "Match analysis is unavailable for this post."}</p>
          {!!why?.tags.length && <div className="row">{why.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</div>}
        </div>
      </>}
      <div role="status">{feedback && feedback !== dismissed && <p className="feedback-toast">{feedback.text}</p>}</div>
    </section>
  );
}
