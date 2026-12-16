"use client";

import { ArrowRight, CaretRight, MagnifyingGlass, Pause, Play } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { VideoPreview } from "@/components/discovery/VideoPreview";
import { useOutthere } from "@/components/providers/OutthereProvider";
import { projectHref } from "@/components/lib/projectView";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { starters } from "./starterPreviews";

export function IntentEntry({ value, onChange, onSubmit, busy, error, focusOnEntry }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; busy: boolean; error?: string; focusOnEntry?: boolean;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => { if (focusOnEntry) input.current?.focus(); }, [focusOnEntry]);
  const reduced = useReducedMotion();
  const { projects } = useOutthere();
  const recent = projects.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return (
    <main className="wrap page-section native-home">
      <h1 className="page-heading">Discover</h1>
      <p className="home-intro">Find your next good idea through real people.</p>
      <form className="goal-composer" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <div className="goal-field">
          <MagnifyingGlass size={22} aria-hidden="true" />
          <label htmlFor="raw-intent" className="sr-only">What do you want to plan?</label>
          <textarea id="raw-intent" rows={1} ref={input} placeholder="What do you want to plan?" value={value} maxLength={1200}
            onChange={(event) => onChange(event.target.value)} aria-describedby={error ? "intent-error" : undefined} />
        </div>
        {(value.trim() || busy) && <button className="pill primary" disabled={busy}>{busy ? "Understanding…" : "Continue"} <ArrowRight size={20} /></button>}
      </form>
      {error && <p id="intent-error" className="intent-error" role="alert">{error}</p>}
      {recent && <Link className="recent-project" href={projectHref(recent.id)}>
        <span><small className="muted">Continue planning</small><strong>{recent.title}</strong></span><CaretRight size={16} aria-hidden="true" />
      </Link>}
      <section className="native-examples" aria-labelledby="examples-heading">
        <div className="starter-heading row spread">
          <h2 id="examples-heading" className="section-heading">Try an idea</h2>
          {!reduced && <button className="icon-button preview-toggle" type="button" aria-label={paused ? "Resume previews" : "Pause previews"}
            onClick={() => setPaused(!paused)}>{paused ? <Play size={18} /> : <Pause size={18} />}</button>}
        </div>
        <div className="ideas-examples">
          {starters.map((starter) => {
            const { title, prompt, poster, credit } = starter;
            return <button key={title} type="button" className="idea-example" disabled={busy} aria-label={title}
              onClick={() => { onChange(prompt); input.current?.focus(); }}>
              <span className="idea-example-photo">
                <VideoPreview post={starter} enabled={!paused} portrait={starter.portrait} poster={
                  <Image src={poster} alt="" fill unoptimized sizes="(max-width: 600px) 50vw, 420px" />
                } />
              </span>
              <span className="starter-meta"><strong>{title}</strong><small className="starter-credit">{credit}</small></span>
            </button>;
          })}
        </div>
        <p className="starter-note muted">Inspiration from cached posts, not current local listings.</p>
      </section>
    </main>
  );
}
