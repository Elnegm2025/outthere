"use client";

import { ArrowRight, CaretRight, MagnifyingGlass } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { useOutthere } from "@/components/providers/OutthereProvider";
import { projectHref } from "@/components/lib/projectView";

const examples = [
  { title: "Bali trip", image: "bali", prompt: "Plan a slow Bali escape with beautiful landscapes and locally owned places to stay." },
  { title: "Japandi apartment", image: "interior", prompt: "Redesign my apartment in a warm Japandi style using practical ideas for a small space." },
  { title: "Unforgettable date night", image: "date", prompt: "Find an unforgettable date night that goes beyond the usual dinner and drinks." },
  { title: "Date night outfit", image: "style", prompt: "Help me put together an outfit for an unforgettable date night." },
  { title: "Learn Italian cooking", image: "cooking", prompt: "Teach me Italian cooking, starting with easy weeknight recipes and working up to fresh pasta." },
  { title: "Weekend plans", image: "weekend", prompt: "Help me find something fun and unexpected to do this weekend." },
];

export function IntentEntry({ value, onChange, onSubmit, busy, error }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; busy: boolean; error?: string;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const { projects } = useOutthere();
  const recent = projects.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return (
    <main className="wrap page-section native-home">
      <h1 className="page-heading">Discover</h1>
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
        <h2 id="examples-heading" className="section-heading">Try an idea</h2>
        <div className="ideas-examples">
          {examples.map((example) => <button key={example.image} type="button" className="idea-example" disabled={busy}
            onClick={() => { onChange(example.prompt); input.current?.focus(); }}>
            <span className="idea-example-photo"><Image src={`/intent-${example.image}.jpg`} alt="" fill sizes="(max-width: 600px) 45vw, 350px" /></span>
            <strong>{example.title}</strong>
          </button>)}
        </div>
      </section>
    </main>
  );
}
