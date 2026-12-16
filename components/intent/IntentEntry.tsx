"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Pause, Play, Sparkle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/lib/useReducedMotion";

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
  const [exampleIndex, setExampleIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (reduceMotion || focused || value || busy || paused) return;
    const timer = window.setInterval(() => setExampleIndex((index) => (index + 1) % examples.length), 4200);
    return () => window.clearInterval(timer);
  }, [busy, focused, paused, reduceMotion, value]);

  return (
    <main className="intent-landing">
      <div className="wrap">
        <section className="intent-hero" aria-labelledby="intent-heading">
          <span className="eyebrow hero-kicker"><Sparkle weight="fill" /> The social discovery studio</span>
          <h1 id="intent-heading">What are you<br /> <em>curious about?</em></h1>
          <p className="intent-subtitle">Find ideas through real people. Make them your own.</p>
          <form className="intent-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
            <label htmlFor="raw-intent" className="sr-only">What would you like to discover?</label>
            <div className="composer-input">
              <textarea id="raw-intent" rows={3} ref={input} placeholder={focused ? "I want to…" : undefined} value={value} maxLength={1200}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onChange={(event) => onChange(event.target.value)} aria-describedby={error ? "intent-error" : undefined} />
              {!value && !focused && <div className="composer-example" aria-hidden="true">
                {reduceMotion ? examples[0].prompt : <AnimatePresence initial={false} mode="wait">
                  <motion.span key={exampleIndex} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }} transition={{ type: "spring", stiffness: 240, damping: 26 }}>
                    {examples[exampleIndex].prompt}
                  </motion.span>
                </AnimatePresence>}
              </div>}
            </div>
            <div className="row spread composer-footer">
              <div className="row">
                <span className="eyebrow"><Sparkle size={15} /> Any intention</span>
                {!reduceMotion && !value && <button className="icon-button composer-pause" type="button"
                  aria-label={paused ? "Resume example prompts" : "Pause example prompts"} onClick={() => setPaused(!paused)}>
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                </button>}
              </div>
              <button className="pill primary" disabled={busy || !value.trim()}>{busy ? "Interpreting…" : error ? "Retry" : "Explore"} <ArrowRight size={19} /></button>
            </div>
          </form>
          {error && <p id="intent-error" className="intent-error panel" role="alert">{error}</p>}
        </section>
        <section className="intent-examples" aria-labelledby="examples-heading">
          <div className="row spread">
            <h2 id="examples-heading" className="section-heading"><ArrowDown size={16} /> Find a starting point</h2>
            <span className="eyebrow">Try a prompt</span>
          </div>
          <div className="example-fan">
            {examples.map((example, index) => (
              <motion.button key={example.image} type="button" className="example-cover"
                whileHover={reduceMotion ? undefined : { y: -4 }} whileTap={reduceMotion ? undefined : { scale: .97 }}
                transition={{ type: "spring", stiffness: 340, damping: 24 }} disabled={busy}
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
