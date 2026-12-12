"use client";

import { ArrowLeft, CircleNotch, Compass, Plus, SlidersHorizontal } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type {
  DiscoveryPlan, Intent, PreferenceSchema, PreferenceValue, PreferenceValues, Project, Reaction, ReactionType, SocialContent,
} from "@/lib/contracts";
import { buildOutcome } from "@/lib/outcome/builder";
import { AdaptivePreferences } from "@/components/intent/AdaptivePreferences";
import { IntentEntry } from "@/components/intent/IntentEntry";
import { postDiscover, postIntent, postRealityCheck } from "@/components/lib/api";
import { applyPreferenceDefaults, emptyDiscovery, orderContent, retainDiscovery } from "@/components/lib/journey";
import { labelsFor, outcomeLabels } from "@/components/lib/themes";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { OutcomeBoard } from "@/components/outcome/OutcomeBoard";
import { useOutthere } from "@/components/providers/OutthereProvider";
import { DiscoveryProgress } from "./DiscoveryProgress";
import { RealityCheckDrawer } from "./RealityCheckDrawer";
import type { RealityState } from "./RealityCheckDrawer";
import { VerticalDiscoveryViewer } from "./VerticalDiscoveryViewer";

type Stage = "entry" | "preferences" | "finding" | "results";

export function DiscoveryJourney({ resumeId, startOnOutcome }: { resumeId: string | null; startOnOutcome: boolean }) {
  const {
    hydrated, profile, projects, completeOnboarding, createOrUpdateProject, changeProject,
    setActiveProjectId, addReaction, toggleSaveContent, updateOutcome,
  } = useOutthere();
  const [projectId, setProjectId] = useState(resumeId);
  const [stage, setStage] = useState<Stage>(resumeId ? "results" : "entry");
  const [tab, setTab] = useState<"discovery" | "outcome">(startOnOutcome ? "outcome" : "discovery");
  const [raw, setRaw] = useState("");
  const [schema, setSchema] = useState<PreferenceSchema | null>(null);
  const [draftIntent, setDraftIntent] = useState<Intent | null>(null);
  const [preferences, setPreferences] = useState<PreferenceValues>({});
  const [answers, setAnswers] = useState<PreferenceValues>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [buildError, setBuildError] = useState<string>();
  const [plan, setPlan] = useState<DiscoveryPlan | null>(null);
  const [feed, setFeed] = useState<SocialContent[] | null>(null);
  const [feedVersion, setFeedVersion] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string } | null>(null);
  const [reality, setReality] = useState<{ id: string; state: RealityState } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const pendingReality = useRef<AbortController | null>(null);
  const project = projects.find((item) => item.id === projectId);

  useEffect(() => {
    setActiveProjectId(projectId);
    return () => setActiveProjectId(null);
  }, [projectId, setActiveProjectId]);

  useEffect(() => () => { pending.current?.abort(); pendingReality.current?.abort(); }, []);

  async function interpret(existing?: Project) {
    const rawIntent = existing?.intent.rawIntent ?? raw.trim();
    if (!rawIntent || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError(undefined);
    const response = await postIntent({ rawIntent }, request.signal);
    if (request.signal.aborted) return;
    pending.current = null;
    setBusy(false);
    if (!response.ok) { setError(response.error.message); return; }
    const { intent, preferenceSchema } = response.data;
    const values = applyPreferenceDefaults(preferenceSchema, intent.preferences, existing?.preferences ?? {});
    setSchema(preferenceSchema);
    setDraftIntent(intent);
    setPreferences(values);
    const existingAnswers = intent.clarifications.flatMap(({ id, options }) => {
      const value = existing?.intent.constraints[id];
      return options.some((option) => option.value === value) ? [[id, value]] : [];
    });
    setAnswers(Object.fromEntries(existingAnswers));
    if (!existing) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      createOrUpdateProject({
        id, title: intent.goal, intent, preferences: values, discovery: emptyDiscovery,
        reactions: [], savedContentIds: [], outcome: null, createdAt: now, updatedAt: now,
      });
      setProjectId(id);
    }
    setStage("preferences");
  }

  async function discover(current: Project, intent: Intent, values: PreferenceValues, reactions = current.reactions) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    changeProject(current.id, (stored) => ({ ...stored, intent, preferences: values }));
    setError(undefined);
    setTab("discovery");
    setFeed(null);
    setStage("finding");
    setPlan({ tasks: intent.discoveryTasks });
    const response = await postDiscover({ intent, preferences: values, reactions }, request.signal);
    if (request.signal.aborted) return;
    pending.current = null;
    setStage("results");
    setFeedVersion((previous) => previous + 1);
    if (!response.ok) {
      setPlan(null);
      setError(response.error.message);
      return;
    }
    const { content, analyses, clusters, plan: executed, ranking } = response.data;
    const ranked = orderContent(content, ranking);
    setPlan(executed);
    setFeed(ranked);
    setBuildError(undefined);
    changeProject(current.id, (stored) => ({
      ...stored,
      discovery: retainDiscovery(stored.discovery, { content: ranked, analyses, clusters }),
    }));
    if (ranked.length && !current.outcome) {
      try {
        const outcome = buildOutcome({ ...current, intent, preferences: values, discovery: { content: ranked, analyses, clusters }, reactions }, ranking);
        changeProject(current.id, (stored) => stored.outcome ? stored : { ...stored, outcome });
      } catch (error) {
        setBuildError(error instanceof Error ? error.message : "Could not build an outcome.");
      }
    }
  }

  async function startDiscovery() {
    if (!project || !schema || !draftIntent || pending.current) return;
    if (!Object.keys(answers).length) {
      void discover(project, draftIntent, preferences);
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setError(undefined);
    setBusy(true);
    const response = await postIntent({ rawIntent: project.intent.rawIntent, answers }, request.signal);
    if (request.signal.aborted) return;
    pending.current = null;
    setBusy(false);
    if (!response.ok) { setError(response.error.message); return; }
    const { intent, preferenceSchema } = response.data;
    const values = applyPreferenceDefaults(preferenceSchema, intent.preferences, preferences);
    const previousControls = new Set(schema.controls.map(({ id }) => id));
    setDraftIntent(intent);
    setSchema(preferenceSchema);
    setPreferences(values);
    setAnswers({});
    if (preferenceSchema.controls.some(({ id, required }) => required && !previousControls.has(id) && values[id] === undefined)) {
      return;
    }
    void discover(project, intent, values);
  }

  async function openReality(contentId: string) {
    if (!project) return;
    pendingReality.current?.abort();
    const request = new AbortController();
    pendingReality.current = request;
    setReality({ id: contentId, state: { status: "loading" } });
    const result = await postRealityCheck({ intent: project.intent, contentId }, request.signal);
    if (request.signal.aborted) return;
    setReality({ id: contentId, state: result.ok ? { status: "ready", result: result.data } : { status: "error", message: result.error.message } });
  }

  function react(type: ReactionType, contentId: string) {
    if (!project || pending.current) return;
    const reaction: Reaction = { id: crypto.randomUUID(), type, contentId, createdAt: new Date().toISOString() };
    addReaction(project.id, reaction);
    switch (type) {
      case "save":
        toggleSaveContent(project.id, contentId);
        setFeedback({ text: project.savedContentIds.includes(contentId) ? "Removed from Saved." : "Saved to your collection." });
        break;
      case "reality_check":
        void openReality(contentId);
        break;
      case "refine":
        editPreferences(project);
        break;
      case "more_like_this":
      case "alternatives":
        setFeedback({ text: type === "alternatives" ? "Requested alternative perspectives." : "Requested more posts like this." });
        void discover(project, project.intent, project.preferences, [...project.reactions, reaction]);
        break;
      case "love":
      case "not_my_vibe": {
        const items = feed ?? project.discovery.content;
        const post = items.find(({ id }) => id === contentId);
        if (post) {
          const others = items.filter(({ id }) => id !== contentId);
          setFeed(type === "love" ? [post, ...others] : [...others, post]);
        }
        setFeedback({ text: type === "love" ? "Loved. This post moves up in your feed." : "Noted. This post moves to the end of your feed." });
        break;
      }
    }
  }

  function editPreferences(current: Project) {
    setError(undefined);
    if (schema) {
      setPreferences(current.preferences);
      setStage("preferences");
    } else {
      void interpret(current);
    }
  }

  function reset() {
    setStage("entry");
    setProjectId(null);
    setSchema(null);
    setDraftIntent(null);
    setPreferences({});
    setAnswers({});
    setError(undefined);
    setBuildError(undefined);
    setPlan(null);
    setFeed(null);
    setFeedback(null);
    setRaw("");
  }

  return (
    <>
      {stage === "entry" ? <IntentEntry value={raw} onChange={setRaw} onSubmit={() => void interpret()} busy={busy} error={error} />
        : <main className="wrap page-section stack">
          {!hydrated && <p className="row muted" role="status"><CircleNotch className="spinner" size={20} /> Loading your project…</p>}
          {hydrated && !project && <section className="panel empty-state stack">
            <Compass size={35} className="accent-text" /><h1 className="section-heading">Project not found.</h1>
            <p className="muted">Projects live on the device where you made them.</p>
            <Link href="/projects" className="pill">Back to my projects</Link>
          </section>}
          {project && <>
            <div className="row spread">
              <span className="eyebrow accent-text">{labelsFor(project.intent.domain).label} / Your project</span>
              {!busy && stage !== "finding" && (resumeId
                ? <Link href="/" className="pill"><ArrowLeft size={17} /> New discovery</Link>
                : <button type="button" className="pill" onClick={reset}><ArrowLeft size={17} /> New discovery</button>)}
            </div>
            <h1 className="page-heading project-heading">{project.title}</h1>
            {stage === "preferences" && schema && draftIntent && <AdaptivePreferences intent={draftIntent} schema={schema}
              preferences={preferences} answers={answers} busy={busy} error={error}
              onPreference={(id, value: PreferenceValue | undefined) => setPreferences((previous) => {
                const next = { ...previous };
                if (value === undefined) delete next[id]; else next[id] = value;
                return next;
              })}
              onAnswer={(id, value) => setAnswers((previous) => ({ ...previous, [id]: value }))}
              onStart={() => void startDiscovery()} />}
            {stage === "finding" && plan && <DiscoveryProgress plan={plan} pending />}
            {stage === "results" && <>
              <div className="result-tabs row spread">
                <div className="row" role="group" aria-label="Project views">
                  <button type="button" aria-pressed={tab === "discovery"} onClick={() => setTab("discovery")}>Discovery</button>
                  <button type="button" aria-pressed={tab === "outcome"} onClick={() => setTab("outcome")}>Outcome</button>
                </div>
                <button type="button" className="pill" disabled={busy} onClick={() => editPreferences(project)}><SlidersHorizontal size={17} /> {busy ? "Loading preferences…" : "Edit preferences"}</button>
              </div>
              {tab === "discovery" ? <>
                <VerticalDiscoveryViewer key={feedVersion} content={feed ?? project.discovery.content}
                  analysis={project.discovery.analyses} savedIds={project.savedContentIds} error={error}
                  feedback={feedback} onReaction={react} retry={() => void discover(project, project.intent, project.preferences)} edit={() => editPreferences(project)} />
                {plan && <details className="executed-plan"><summary>See the discovery plan</summary><DiscoveryProgress plan={plan} pending={false} /></details>}
              </> : <>
                {error && <p className="panel" role="alert">{error}</p>}
                {project.outcome ? <OutcomeBoard outcome={project.outcome} content={project.discovery.content}
                  change={(outcome) => updateOutcome(project.id, outcome)} requestAlternative={(id) => react("alternatives", id)} />
                  : <section className="panel empty-state stack">
                    <h2 className="section-heading">Your {outcomeLabels[project.intent.outcomeType].toLowerCase()} starts here.</h2>
                    <p className="muted">{buildError ?? "No outcome has been created yet. Start a blank board and add ideas you want to keep."}</p>
                    <button type="button" className="pill primary" onClick={() => updateOutcome(project.id, {
                      id: crypto.randomUUID(), title: project.title, type: project.intent.outcomeType,
                      sections: [{ id: crypto.randomUUID(), title: labelsFor(project.intent.domain).collection, items: [], supportingContentIds: [] }],
                    })}><Plus size={17} /> Start a blank board</button>
                  </section>}
              </>}
            </>}
          </>}
        </main>}
      {hydrated && !profile.onboarded && <OnboardingModal profile={profile} done={completeOnboarding} skip={() => completeOnboarding()} />}
      {reality && <RealityCheckDrawer state={reality.state} retry={() => void openReality(reality.id)}
        close={() => { pendingReality.current?.abort(); setReality(null); }} />}
    </>
  );
}
