"use client";

import { ArrowRight, Check, CookingPot, HouseLine, Mountains, Sparkle, TShirt, Ticket, X } from "@phosphor-icons/react";
import { useState } from "react";
import type { CSSProperties } from "react";
import type { Profile } from "@/components/providers/OutthereProvider";
import { Overlay } from "./Overlay";

const interests = [
  { label: "Travel", icon: Mountains, color: "#e86a33" },
  { label: "Interiors", icon: HouseLine, color: "#c8a27a" },
  { label: "Food & cooking", icon: CookingPot, color: "#e59a2e" },
  { label: "Style", icon: TShirt, color: "#df4e6b" },
  { label: "Things to do", icon: Ticket, color: "#d8a85b" },
  { label: "Ideas & skills", icon: Sparkle, color: "#77abdd" },
];
const styles = { visual_first: "Visual first", balanced: "Balanced", deep_research: "Deep research", fast_picks: "Fast picks" };
const languages = { en: "English", es: "Spanish", fr: "French", it: "Italian", ar: "Arabic", any: "Any language" };
const budgets = { budget: "Keep it lean", moderate: "Comfortable", elevated: "Worth the splurge", luxury: "Luxury" };

export function InterestTiles({ value, change }: { value: string[]; change: (value: string[]) => void }) {
  return (
    <div className="onboarding-grid">
      {interests.map(({ label, icon: Icon, color }) => {
        const selected = value.includes(label);
        return (
          <button key={label} type="button" className="taste-tile" style={{ "--tile": color } as CSSProperties} aria-pressed={selected}
            onClick={() => change(selected ? value.filter((item) => item !== label) : [...value, label])}>
            <span className="row spread"><Icon size={23} weight="duotone" />{selected && <Check size={17} />}</span>
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function TasteFields({ profile, change }: { profile: Profile; change: (profile: Profile) => void }) {
  return <>
    <label className="field-label">Discovery style
      <select className="field" value={profile.discoveryStyle} onChange={(event) => change({ ...profile, discoveryStyle: event.target.value as Profile["discoveryStyle"] })}>
        {Object.entries(styles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="field-label">Preferred language
      <select className="field" value={profile.preferredLanguage} onChange={(event) => change({ ...profile, preferredLanguage: event.target.value })}>
        {!(profile.preferredLanguage in languages) && <option value={profile.preferredLanguage}>{profile.preferredLanguage}</option>}
        {Object.entries(languages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="field-label">Budget vibe
      <select className="field" value={profile.budgetPreference ?? ""} onChange={(event) => change({
        ...profile, budgetPreference: (event.target.value || undefined) as Profile["budgetPreference"],
      })}>
        <option value="">No preference</option>
        {Object.entries(budgets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  </>;
}

export function OnboardingModal({ profile, done, skip }: { profile: Profile; done: (profile: Profile) => void; skip: () => void }) {
  const [draft, setDraft] = useState(profile);
  const [step, setStep] = useState(1);
  return (
    <Overlay headingId="taste-heading" close={skip}>
      <div className="stack taste-onboarding">
        <div className="row spread">
          <span className="eyebrow accent-text">Your taste / 0{step} of 02</span>
          <button type="button" className="icon-button" onClick={skip} aria-label="Skip onboarding"><X size={18} /></button>
        </div>
        <h2 id="taste-heading" className="section-heading">{step === 1 ? "What are you into?" : "Make it feel like you."}</h2>
        <p className="muted">{step === 1 ? "Pick a few things you love. You can always change them later." : "Set a few defaults, or leave things wide open."}</p>
        {step === 1
          ? <InterestTiles value={draft.interests} change={(value) => setDraft({ ...draft, interests: value })} />
          : <TasteFields profile={draft} change={setDraft} />}
        <div className="row spread sticky-actions">
          {step === 1 ? <button type="button" className="pill" onClick={skip}>Skip for now</button>
            : <button type="button" className="pill" onClick={() => setStep(1)}>Back</button>}
          <button type="button" className="pill primary" onClick={() => step === 1 ? setStep(2) : done(draft)}>
            {step === 1 ? "Continue" : "Done"} <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </Overlay>
  );
}
