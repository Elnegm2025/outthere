"use client";

import { ArrowCounterClockwise, Check } from "@phosphor-icons/react";
import { useState } from "react";
import { setGlassTint, useGlassTint } from "@/components/nav/useGlassTint";
import { InterestTiles, OnboardingModal, TasteFields } from "@/components/onboarding/OnboardingModal";
import { useOutthere } from "@/components/providers/OutthereProvider";
import type { Profile } from "@/components/providers/OutthereProvider";

function preferenceStatus(persisted: boolean) {
  return persisted
    ? "Profile preferences saved."
    : "Updated for this session only — browser storage is unavailable.";
}

function ProfileFields({ initial }: { initial: Profile }) {
  const { setProfile, completeOnboarding } = useOutthere();
  const [draft, setDraft] = useState(initial);
  const [replay, setReplay] = useState(false);
  const [status, setStatus] = useState("");
  function change(profile: Profile) {
    setDraft(profile);
    setStatus("");
  }
  return (
    <>
      <form className="panel stack profile-form" onSubmit={(event) => {
        event.preventDefault();
        setStatus(preferenceStatus(setProfile(draft)));
      }}>
        <fieldset className="stack">
          <legend className="section-heading">Your interests</legend>
          <InterestTiles value={draft.interests} change={(interests) => change({ ...draft, interests })} />
        </fieldset>
        <TasteFields profile={draft} change={change} />
        <div className="row">
          <button className="pill primary"><Check size={17} /> Save preferences</button>
          <button type="button" className="pill" onClick={() => setReplay(true)}><ArrowCounterClockwise size={17} /> Replay onboarding</button>
        </div>
        <p className="muted" role="status">{status}</p>
      </form>
      {replay && <OnboardingModal profile={draft} skip={() => setReplay(false)} done={(profile) => {
        const persisted = completeOnboarding(profile);
        setDraft({ ...profile, onboardingCompleted: true });
        setStatus(preferenceStatus(persisted));
        setReplay(false);
      }} />}
    </>
  );
}

export default function ProfilePage() {
  const { profile, hydrated } = useOutthere();
  const tint = useGlassTint();
  return (
    <main className="wrap page-section stack">
      <header>
        <h1 className="page-heading">Profile</h1>
        <p className="muted">Keep your taste and preferences up to date. They stay on this device.</p>
      </header>
      <section className="panel stack" aria-labelledby="appearance-title">
        <h2 className="section-heading" id="appearance-title">Appearance</h2>
        <label className="field-label">Liquid Glass tint
          <input type="range" min="0" max="100" value={tint} onChange={(event) => setGlassTint(event.target.valueAsNumber)} />
        </label>
        <div className="row spread muted glass-scale"><span>Clear</span><span>Tinted</span></div>
      </section>
      {hydrated ? <ProfileFields initial={profile} /> : <p role="status" className="muted">Loading your preferences…</p>}
    </main>
  );
}
