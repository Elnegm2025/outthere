"use client";

import { BookmarkSimple, CaretLeft, CaretRight, DotsThree, Heart, Pause, Play, Scales, ThumbsDown, X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import type { Cluster, ContentAnalysis, DiscoveryPlan, DiscoveryStage, ReactionType, SocialContent } from "@/lib/contracts";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { Overlay } from "@/components/onboarding/Overlay";
import { ContentAttribution, creatorLabel } from "./ContentAttribution";
import { ContentPreview } from "./ContentPreview";
import { DiscoveryProgress } from "./DiscoveryProgress";
import { ReelEmbed, reelEmbedUrl } from "./ReelEmbed";
import { VideoPreview } from "./VideoPreview";

function grouped(content: SocialContent[], clusters: Cluster[]) {
  const themes = new Map<string, SocialContent[]>();
  for (const post of content) {
    const label = clusters.find(({ supportingContentIds }) => supportingContentIds.includes(post.id))?.label ?? "More ideas";
    const posts = themes.get(label) ?? [];
    posts.push(post);
    themes.set(label, posts);
  }
  return [...themes];
}

export function IdeasViewer({ content, analysis, clusters, savedIds, error, feedback, onReaction, retry, edit, plan, stages,
  notice, enabled, paused, openOutcome }: {
  content: SocialContent[]; analysis: ContentAnalysis[]; clusters: Cluster[]; savedIds: string[];
  error?: string; feedback: { text: string } | null; onReaction: (type: ReactionType, id: string) => void;
  retry: () => void; edit: () => void; plan: DiscoveryPlan | null; stages?: DiscoveryStage[];
  notice?: string; enabled: boolean; paused: boolean; openOutcome: () => void;
}) {
  const [selection, setSelection] = useState<string>();
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [warmed, setWarmed] = useState<string[]>([]);
  const [sheet, setSheet] = useState<"more" | "stages">();
  const [reaction, setReaction] = useState<Record<string, "love" | "not_my_vibe">>({});
  const [frame, setFrame] = useState<SocialContent["frames"][number]>();
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const current = content.find((post) => post.id === selection);
  const position = current ? content.indexOf(current) + 1 : 0;
  const match = (post: SocialContent) => analysis.find(({ contentId }) => post.id === contentId);
  const actionRow = (post: SocialContent) => {
    const saved = savedIds.includes(post.id);
    return <div className="idea-actions" role="group" aria-label="Post actions">
      <button type="button" aria-pressed={saved} onClick={() => onReaction("save", post.id)}><BookmarkSimple weight={saved ? "fill" : "regular"} size={22} />{saved ? "Saved" : "Save"}</button>
      <button type="button" aria-pressed={reaction[post.id] === "love"} onClick={() => {
        setReaction({ ...reaction, [post.id]: "love" }); onReaction("love", post.id);
      }}><Heart weight={reaction[post.id] === "love" ? "fill" : "regular"} size={22} />Love</button>
      <button type="button" aria-pressed={reaction[post.id] === "not_my_vibe"} onClick={() => {
        setReaction({ ...reaction, [post.id]: "not_my_vibe" }); onReaction("not_my_vibe", post.id);
      }}><ThumbsDown weight={reaction[post.id] === "not_my_vibe" ? "fill" : "regular"} size={22} />Less</button>
      <button type="button" aria-label="Reality Check" onClick={() => onReaction("reality_check", post.id)}><Scales size={22} />Check</button>
    </div>;
  };

  function open(post: SocialContent) {
    const index = content.indexOf(post);
    setWarmed((previous) => [...new Set([...previous, ...content.slice(index, index + 3).map(({ id }) => id)])]);
    setSelection(post.id);
    setPlaying(false);
    setExpanded(false);
    setFrame(undefined);
    requestAnimationFrame(() => { detailHeading.current?.focus(); });
  }

  function back() {
    setSelection(undefined);
    setPlaying(false);
    if (selection) requestAnimationFrame(() => triggers.current.get(selection)?.focus());
  }

  return <LayoutGroup><section className="ideas-viewer stack" aria-label="Discovery results">
    {notice && <p className="panel" role="status">{notice}</p>}
    {feedback && <p role="status" className="idea-feedback">{feedback.text}</p>}
    {error && <div className="panel stack"><p role="alert">{error}</p><button type="button" className="pill" onClick={retry}>Retry discovery</button></div>}
    {!error && !content.length && <div className="panel empty-state stack"><h2 className="section-heading">No matches this time</h2>
      <p className="muted">Change your preferences to look for different posts.</p><button type="button" className="pill" onClick={edit}>Edit preferences</button></div>}
    {!current && <div className="idea-list stack">
      <header className="row spread">
        <h2 className="section-heading">{content.length} {content.length === 1 ? "idea" : "ideas"}</h2>
        <div className="row">
          {plan && <button type="button" className="pill" onClick={() => setSheet("stages")}>{content.length ? "How discovery worked" : "See the discovery plan"}</button>}
          {!reduced && content.length > 0 && <button type="button" className="icon-button preview-toggle" aria-label={previewPaused ? "Resume idea previews" : "Pause idea previews"}
            onClick={() => setPreviewPaused(!previewPaused)}>{previewPaused ? <Play size={18} /> : <Pause size={18} />}</button>}
        </div>
      </header>
      {grouped(content, clusters).map(([label, posts]) => <section className="stack" key={label}>
        <h3 className="idea-theme">{label}</h3>
        {posts.map((post) => <article key={post.id} className="idea-card stack">
          <motion.button type="button" className="idea-media source-thumbnail" layoutId={reduced ? undefined : post.id}
            transition={{ type: "spring", stiffness: 380, damping: 34 }} aria-label="View post" ref={(element) => {
            if (element) triggers.current.set(post.id, element); else triggers.current.delete(post.id);
          }} onClick={() => open(post)}>
            <VideoPreview post={post} enabled={enabled && !paused && !previewPaused && !current && !sheet}
              poster={<ContentPreview content={post} eager={content.indexOf(post) < 3} sizes="(min-width: 1024px) 620px, 95vw" />} />
          </motion.button>
          <ContentAttribution content={post} />
          <p>{match(post)?.reason ?? "Match analysis unavailable"}</p>
          {actionRow(post)}
        </article>)}
      </section>)}
      {!!content.length && <button type="button" className="pill primary" onClick={openOutcome}>Open your plan <CaretRight size={20} /></button>}
    </div>}
    <section className="post-detail stack" hidden={!current}>
      {current && <header className="row spread">
        <button type="button" className="back-link" onClick={back}><CaretLeft size={22} /> Ideas</button>
        <h2 ref={detailHeading} tabIndex={-1}>Post {position} of {content.length}</h2>
        <button type="button" className="icon-button" aria-label="More post actions" onClick={() => setSheet("more")}><DotsThree size={24} /></button>
      </header>}
      <div className="detail-players" data-expanded={expanded}>
        {content.filter(({ id }) => warmed.includes(id)).map((post) => {
          const source = reelEmbedUrl(post);
          const selected = post.id === current?.id;
          return <div key={post.id} className="detail-player source-thumbnail" hidden={!selected}>
            {selected && <motion.div className="detail-poster" layoutId={reduced ? undefined : post.id}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}>
              <ContentPreview content={post} preferred={frame?.url} eager sizes="(min-width: 1024px) 620px, 95vw" />
            </motion.div>}
            {source && <ReelEmbed platform={post.platform} title={`${post.platform} post by ${creatorLabel(post)}`} source={source}
              active={selected && enabled && playing && !paused && !sheet && !frame} />}
          </div>;
        })}
      </div>
      {current && <>
        <ContentAttribution content={current} />
        {reelEmbedUrl(current) && <div className="row">
          <button type="button" className="pill" onClick={() => { setFrame(undefined); setPlaying(!playing); }}>
            {playing ? <Pause size={22} /> : <Play size={22} />}{playing ? "Pause" : "Play muted"}
          </button>
          <button type="button" className="pill" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Fit preview" : "Expand preview"}</button>
        </div>}
        <p>{match(current)?.reason ?? "Match analysis unavailable"}</p>
        {current.captionExcerpt && <details><summary>Original caption</summary><p>{current.captionExcerpt}</p></details>}
        {!!current.frames.length && <div className="row" aria-label="Source frames">
          {current.frames.map((item, index) => <button key={`${item.url}-${index}`} type="button" className="chip"
            aria-pressed={frame === item} onClick={() => setFrame(frame === item ? undefined : item)}>{Math.floor(item.timestampSeconds)}s</button>)}
        </div>}
        {actionRow(current)}
        <div className="row spread">
          <button type="button" className="pill" disabled={position <= 1} onClick={() => open(content[position - 2])}><CaretLeft size={22} /> Previous</button>
          <button type="button" className="pill" disabled={position === content.length} onClick={() => open(content[position])}>Next <CaretRight size={22} /></button>
        </div>
      </>}
    </section>
    {sheet && <Overlay drawer headingId="ideas-sheet-heading" close={() => setSheet(undefined)}>
      <div className="stack">
        <header className="row spread"><h2 className="section-heading" id="ideas-sheet-heading">{sheet === "stages" ? "How discovery worked" : "Post actions"}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setSheet(undefined)}><X size={22} /></button></header>
        {sheet === "stages" && plan && <DiscoveryProgress plan={plan} stages={stages} pending={false} />}
        {sheet === "more" && current && <>
          <button type="button" className="pill" onClick={() => { setSheet(undefined); onReaction("more_like_this", current.id); }}>More like this</button>
          <button type="button" className="pill" onClick={() => { setSheet(undefined); onReaction("alternatives", current.id); }}>Find alternatives</button>
          {plan && <button type="button" className="pill" onClick={() => setSheet("stages")}>How discovery worked</button>}
        </>}
      </div>
    </Overlay>}
  </section></LayoutGroup>;
}
