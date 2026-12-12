"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Sparkle } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useRef } from "react";

const examples = [
  { title: "Bali escape", category: "Travel", image: "bali", prompt: "Plan a slow Bali escape with beautiful landscapes and locally owned places to stay." },
  { title: "Japandi apartment redesign", category: "Interiors", image: "interior", prompt: "Redesign my apartment in a warm Japandi style using practical ideas for a small space." },
  { title: "Unforgettable date night", category: "Experiences", image: "date", prompt: "Find an unforgettable date night that goes beyond the usual dinner and drinks." },
  { title: "Personal style refresh", category: "Style", image: "style", prompt: "Refresh my personal style with everyday outfit ideas and pieces I can rewear." },
  { title: "Learn Italian cooking", category: "Cooking", image: "cooking", prompt: "Teach me Italian cooking, starting with easy weeknight recipes and working up to fresh pasta." },
  { title: "Weekend plans", category: "Lifestyle", image: "weekend", prompt: "Help me find something fun and unexpected to do this weekend." },
];

export function IntentEntry({ value, onChange, onSubmit, busy, error }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; busy: boolean; error?: string;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const reduceMotion = useReducedMotion();
  return (
    <main className="intent-landing">
      <div className="wrap">
        <section className="intent-hero" aria-labelledby="intent-heading">
          <span className="eyebrow hero-kicker"><Sparkle weight="fill" /> The social discovery studio</span>
          <h1 id="intent-heading">What are you in the <em>mood for?</em></h1>
          <p className="muted">Whatever you&apos;re looking for, find it through real people.</p>
          <form className="intent-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
            <label htmlFor="raw-intent" className="sr-only">What would you like to discover?</label>
            <textarea id="raw-intent" rows={2} ref={input} placeholder="I want to…" value={value} maxLength={1200}
              onChange={(event) => onChange(event.target.value)} aria-describedby={error ? "intent-error" : undefined} />
            <button className="pill primary" disabled={busy || !value.trim()}>{busy ? "Interpreting…" : error ? "Retry" : "Explore"} <ArrowRight size={19} /></button>
          </form>
          {error && <p id="intent-error" className="intent-error panel" role="alert">{error}</p>}
        </section>
        <section className="intent-examples" aria-labelledby="examples-heading">
          <div className="row spread">
            <h2 id="examples-heading" className="eyebrow"><ArrowDown size={13} /> A few places to start</h2>
            <span className="eyebrow examples-index">01 – 06 / Intent cards</span>
          </div>
          <div className="example-fan">
            {examples.map((example, index) => (
              <motion.button key={example.image} type="button" className="example-cover"
                whileHover={reduceMotion ? undefined : { y: -9 }} disabled={busy}
                onClick={() => { onChange(example.prompt); input.current?.focus(); }}>
                <Image src={`/intent-${example.image}.jpg`} alt="" fill sizes="(max-width: 48rem) 44vw, 180px" />
                <span className="example-index">0{index + 1}</span>
                <span className="example-detail">
                  <span className="eyebrow">{example.category}</span>
                  <strong>{example.title}</strong>
                </span>
                <ArrowUpRight className="example-arrow" size={16} />
              </motion.button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
