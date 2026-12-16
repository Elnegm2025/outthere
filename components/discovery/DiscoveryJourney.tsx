"use client";

import { CaretLeft, CircleNotch, Compass, Plus, SlidersHorizontal } from "@phosphor-icons/react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DiscoveryPlan, DiscoveryResult, DiscoveryStage, Intent, PreferenceSchema, PreferenceValue, PreferenceValues, Project, RankedContent, Reaction, ReactionType,
} from "@/lib/contracts";
import { buildOutcome } from "@/lib/outcome/builder";
import { suggestProjectTitle } from "@/lib/projects/store";
import { AdaptivePreferences } from "@/components/intent/AdaptivePreferences";
import { IntentEntry } from "@/components/intent/IntentEntry";
import { postDiscover, postIntent, postRealityCheck } from "@/components/lib/api";
import { applyPreferenceDefaults, emptyDiscovery, hasRequiredPreferences, orderContent, rankProject, retainDiscovery, shouldSkipPreferences, updatePreference } from "@/components/lib/journey";
import { refreshProjectOutcome } from "@/components/lib/outcomeEvidence";
import { labelsFor, outcomeLabels } from "@/components/lib/themes";
import { useReducedMotion } from "@/components/lib/useReducedMotion";
import { rememberProjectView } from "@/components/lib/projectView";
import { Overlay } from "@/components/onboarding/Overlay";
import { OutcomeBoard } from "@/components/outcome/OutcomeBoard";
import { useOutthere } from "@/components/providers/OutthereProvider";
import { DiscoveryProgress } from "./DiscoveryProgress";
import { RealityCheckDrawer } from "./RealityCheckDrawer";
import type { RealityState } from "./RealityCheckDrawer";
import { IdeasViewer } from "./IdeasViewer";

type Stage = "entry" | "preferences" | "finding" | "results";

export function DiscoveryJourney({ resumeId, startOnOutcome, focusOnEntry }: {
  resumeId: string | null; startOnOutcome: boolean; focusOnEntry?: boolean;
}) {
  const {
    hydrated, profile, projects, createOrUpdateProject, changeProject,
    setActiveProjectId, reactToContent, updateOutcome,
  } = useOutthere();
  const [projectId, setProjectId] = useState(resumeId);
  const [stage, setStage] = useState<Stage>(resumeId ? "results" : "entry");
  const [tab, setTab] = useState<"discovery" | "outcome">(startOnOutcome ? "outcome" : "discovery");
  const [raw, setRaw] = useState("");
  const [schema, setSchema] = useState<PreferenceSchema | null>(null);
  const [draftIntent, setDraftIntent] = useState<Intent | null>(null);
  const [overrides, setOverrides] = useState<PreferenceValues>({});
  const preferences = schema && draftIntent ? applyPreferenceDefaults(schema, draftIntent, overrides) : {};
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [buildError, setBuildError] = useState<string>();
  const [refreshStatus, setRefreshStatus] = useState<{ text: string; error?: boolean }>();
  const [plan, setPlan] = useState<DiscoveryPlan | null>(null);
  const [discoveryStages, setDiscoveryStages] = useState<DiscoveryStage[]>();
  const [liveAvailability, setLiveAvailability] = useState<DiscoveryResult["liveAvailability"]>();
  const [refining, setRefining] = useState(false);
  const reduceMotion = useReducedMotion();
  const [freshIds, setFreshIds] = useState<string[] | null>(null);
  const [apiRanking, setApiRanking] = useState<RankedContent[] | null>(null);
  const [feedVersion, setFeedVersion] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string } | null>(null);
  const [reality, setReality] = useState<{ id: string; state: RealityState } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const pendingReality = useRef<AbortController | null>(null);
  const viewScroll = useRef({ discovery: 0, outcome: 0 });
  const project = projects.find((item) => item.id === projectId);
  const projectTitle = project && (project.title === project.intent.goal || project.title === project.intent.rawIntent
    ? suggestProjectTitle(project.intent) : project.title);
  const rankedFeed = useMemo(() => {
    if (!project) return [];
    const ranking = apiRanking ?? rankProject(project);
    const content = freshIds === null ? project.discovery.content : project.discovery.content.filter(({ id }) => freshIds.includes(id));
    return orderContent(content, ranking);
  }, [apiRanking, freshIds, project]);
  const newDiscovery = resumeId
    ? <Link href="/" className="back-link"><CaretLeft size={22} /> Discover</Link>
    : <button type="button" className="back-link" onClick={reset}><CaretLeft size={22} /> Discover</button>;

  function setView(view: typeof tab) {
    if (view === tab) return;
    const screen = document.getElementById("screen-scroll");
    const full = screen?.closest('[data-layout="full"]') && window.matchMedia("(min-width: 1024px)").matches;
    if (screen && !full) {
      viewScroll.current[tab] = screen.scrollTop;
      requestAnimationFrame(() => { screen.scrollTop = viewScroll.current[view]; });
    }
    setTab(view);
    if (projectId) {
      rememberProjectView(projectId, view);
    }
  }

  useEffect(() => {
    setActiveProjectId(projectId);
    return () => setActiveProjectId(null);
  }, [projectId, setActiveProjectId]);

  useEffect(() => () => { pending.current?.abort(); pendingReality.current?.abort(); }, []);

  useEffect(() => {
    document.getElementById("screen-scroll")?.scrollTo({ top: 0, behavior: "instant" });
  }, [stage]);

  async function interpret(existing?: Project) {
    const rawIntent = existing?.intent.rawIntent ?? raw.trim();
    if (!rawIntent || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError(undefined);
    const savedValues = existing?.preferences ?? {};
    const savedAnswers = existing ? { ...existing.intent.constraints, ...existing.intent.preferences, ...savedValues } : undefined;
    let response = await postIntent({ rawIntent, answers: savedAnswers }, request.signal);
    if (!request.signal.aborted && !existing && profile.budgetPreference && response.ok
      && response.data.intent.constraints.budget === undefined && response.data.intent.preferences.budget === undefined
      && response.data.preferenceSchema.controls.some(({ id }) => id === "budget")) {
      response = await postIntent({ rawIntent, answers: { budget: profile.budgetPreference } }, request.signal);
    }
    if (request.signal.aborted) return;
    pending.current = null;
    setBusy(false);
    if (!response.ok) { setError(response.error.message); return; }
    const { intent, preferenceSchema } = response.data;
    const values = applyPreferenceDefaults(preferenceSchema, intent, savedValues);
    setSchema(preferenceSchema);
    setDraftIntent(intent);
    setOverrides(savedValues);
    if (!existing) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const newProject: Project = {
        id, title: intent.goal, intent, preferences: values, discovery: emptyDiscovery,
        reactions: [], savedContentIds: [], outcome: null, createdAt: now, updatedAt: now,
      };
      createOrUpdateProject(newProject);
      setProjectId(id);
      if (shouldSkipPreferences(intent, preferenceSchema, values)) {
        void discover(newProject, intent, values);
        return;
      }
    }
    setStage("preferences");
  }

  async function discover(current: Project, intent: Intent, values: PreferenceValues, bypassCache = false) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    changeProject(current.id, (stored) => ({ ...stored, intent, preferences: values }));
    if (new URLSearchParams(window.location.search).get("project") !== current.id) {
      window.history.replaceState(null, "", `/?project=${encodeURIComponent(current.id)}`);
    }
    setError(undefined);
    setTab("discovery");
    rememberProjectView(current.id, "discovery");
    setRefining(false);
    setFreshIds(null);
    setApiRanking(null);
    setStage("finding");
    setDiscoveryStages(undefined);
    setLiveAvailability(undefined);
    setPlan({ tasks: intent.discoveryTasks });
    const response = await postDiscover({ intent, preferences: values, reactions: current.reactions }, request.signal, bypassCache);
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
    setDiscoveryStages(response.data.stages);
    setLiveAvailability(response.data.liveAvailability);
    setFreshIds(ranked.map(({ id }) => id));
    setApiRanking(ranking);
    setBuildError(undefined);
    setRefreshStatus(undefined);
    changeProject(current.id, (stored) => ({
      ...stored,
      discovery: retainDiscovery(stored.discovery, { content: ranked, analyses, clusters }),
    }));
    if (ranked.length && !current.outcome) {
      try {
        const outcome = buildOutcome({ ...current, intent, preferences: values, discovery: { content: ranked, analyses, clusters } }, ranking);
        changeProject(current.id, (stored) => stored.outcome ? stored : { ...stored, outcome });
      } catch (error) {
        setBuildError(error instanceof Error ? error.message : "Could not build an outcome.");
      }
    }
  }

  async function startDiscovery(skipOptional: boolean) {
    if (!project || !schema || !draftIntent || pending.current) return;
    if (!hasRequiredPreferences(schema, preferences)) return;
    const activeOverrides = skipOptional
      ? Object.fromEntries(schema.controls.flatMap(({ id, required }) =>
          required && Object.hasOwn(overrides, id) ? [[id, overrides[id]]] : []))
      : overrides;
    const submittedOverrides = skipOptional ? { ...project.preferences, ...activeOverrides } : overrides;
    const submittedPreferences = skipOptional ? applyPreferenceDefaults(schema, draftIntent, submittedOverrides) : preferences;
    if (!Object.keys(activeOverrides).length) {
      void discover(project, draftIntent, { ...submittedOverrides, ...submittedPreferences });
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setError(undefined);
    setBusy(true);
    const response = await postIntent({ rawIntent: project.intent.rawIntent, answers: { ...submittedPreferences, ...submittedOverrides } }, request.signal);
    if (request.signal.aborted) return;
    pending.current = null;
    setBusy(false);
    if (!response.ok) { setError(response.error.message); return; }
    const { intent, preferenceSchema } = response.data;
    const updatedOverrides = Object.fromEntries(Object.entries(submittedOverrides).map(([id, value]) => [
      id, intent.preferences[id] ?? intent.constraints[id] ?? value,
    ]));
    const values = { ...updatedOverrides, ...applyPreferenceDefaults(preferenceSchema, intent, updatedOverrides) };
    setDraftIntent(intent);
    setSchema(preferenceSchema);
    setOverrides(updatedOverrides);
    if (!hasRequiredPreferences(preferenceSchema, values)) return;
    void discover(project, intent, values);
  }

  async function openReality(contentId: string) {
    if (!project) return;
    pendingReality.current?.abort();
    const request = new AbortController();
    pendingReality.current = request;
    setReality({ id: contentId, state: { status: "loading" } });
    const result = await postRealityCheck({ intent: project.intent, preferences: project.preferences, contentId }, request.signal);
    if (request.signal.aborted) return;
    setReality({ id: contentId, state: result.ok ? { status: "ready", result: result.data } : { status: "error", message: result.error.message } });
  }

  function react(type: ReactionType, contentId: string) {
    if (!project || pending.current) return;
    const unsave = type === "save" && project.savedContentIds.includes(contentId);
    const reaction: Reaction = {
      id: crypto.randomUUID(), type, contentId, createdAt: new Date().toISOString(), ...(unsave ? { note: "unsave" } : {}),
    };
    const updated = reactToContent(project.id, reaction);
    if (!updated) return;
    setApiRanking(null);
    switch (type) {
      case "save":
        setFeedback({ text: unsave ? "Removed from Saved." : "Saved to your collection." });
        break;
      case "reality_check":
        void openReality(contentId);
        break;
      case "refine":
        editPreferences(updated);
        break;
      case "more_like_this":
      case "alternatives":
        setFeedback({ text: type === "alternatives" ? "Requested alternative perspectives." : "Requested more posts like this." });
        void discover(updated, updated.intent, updated.preferences);
        break;
      case "love":
      case "not_my_vibe": {
        setFeedback({ text: type === "love" ? "Loved. Your feed now favors similar posts." : "Noted. Your feed now favors different posts." });
        break;
      }
    }
  }

  function refreshOutcome(current: Project) {
    try {
      const updated = changeProject(current.id, refreshProjectOutcome);
      if (updated) setRefreshStatus({ text: "Outcome refreshed." });
    } catch (error) {
      setRefreshStatus({ text: error instanceof Error ? error.message : "Could not refresh the outcome.", error: true });
    }
  }

  function editPreferences(current: Project) {
    setError(undefined);
    setRefining(true);
    if (schema) {
      setOverrides(current.preferences);
      setDraftIntent(current.intent);
      setStage("preferences");
    } else {
      void interpret(current);
    }
  }

  function reset() {
    window.history.replaceState(null, "", "/");
    setStage("entry");
    setProjectId(null);
    setSchema(null);
    setDraftIntent(null);
    setOverrides({});
    setError(undefined);
    setBuildError(undefined);
    setPlan(null);
    setDiscoveryStages(undefined);
    setLiveAvailability(undefined);
    setRefining(false);
    setFreshIds(null);
    setApiRanking(null);
    setRefreshStatus(undefined);
    setFeedback(null);
  }

  const preferenceForm = stage === "preferences" && schema && draftIntent && <AdaptivePreferences intent={draftIntent} schema={schema}
    preferences={preferences} answers={overrides} busy={busy} error={error}
    onPreference={(id, value: PreferenceValue | undefined) => setOverrides((previous) => updatePreference(previous, id, value))}
    onAnswer={(id, value) => setOverrides((previous) => updatePreference(previous, id, value))}
    onStart={(skipOptional) => void startDiscovery(skipOptional)} />;
  const showResults = stage === "results" || (stage === "preferences" && refining);
  function closeRefine() { setRefining(false); setStage("results"); }

  return (
    <MotionConfig reducedMotion="user">
      <div className="journey-root">
      {stage === "entry" ? <IntentEntry value={raw} onChange={setRaw} onSubmit={() => void interpret()} busy={busy} error={error} focusOnEntry={focusOnEntry} />
        : <motion.main className="wrap journey-main stack" data-stage={stage}
          initial={reduceMotion ? false : { y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 28 }}>
          {!hydrated && <p className="row muted" role="status"><CircleNotch className="spinner" size={20} /> Loading your project…</p>}
          {hydrated && !project && <section className="panel empty-state stack">
            <Compass size={35} className="accent-text" /><h1 className="section-heading">Project not found.</h1>
            <p className="muted">Projects live on the device where you made them.</p>
            <Link href="/projects" className="pill">Back to my projects</Link>
          </section>}
          {project && <>
            <div className="project-header stack">
              {!busy && (refining && stage === "preferences"
                ? <button type="button" className="back-link" onClick={() => { setRefining(false); setStage("results"); }}><CaretLeft size={22} /> Back</button>
                : newDiscovery)}
              <h1 id="project-title" className="project-heading">{projectTitle}</h1>
              <p className="project-prompt muted">{project.intent.rawIntent}</p>
            </div>
            {refining && preferenceForm ? <Overlay drawer headingId="refine-heading" close={closeRefine}>
              <div className="row spread"><h2 id="refine-heading" className="section-heading">Refine</h2>
                <button type="button" className="pill" onClick={closeRefine}>Close</button></div>
              {preferenceForm}
            </Overlay> : preferenceForm}
            {stage === "finding" && plan && <>
              <DiscoveryProgress plan={plan} pending />
            </>}
            {showResults && <>
              <div className="result-tabs row spread">
                <div className="row" role="group" aria-label="Project views">
                  <button type="button" aria-pressed={tab === "discovery"} onClick={() => setView("discovery")}>Ideas</button>
                  <button type="button" aria-pressed={tab === "outcome"} onClick={() => setView("outcome")}>
                    {project.intent.outcomeType === "itinerary" ? "Itinerary" : project.intent.outcomeType.includes("board") ? "Board" : "Plan"}
                  </button>
                </div>
                <button type="button" className="pill" aria-label="Edit preferences" disabled={busy} onClick={() => editPreferences(project)}><SlidersHorizontal size={22} /> {busy ? "Loading…" : "Refine"}</button>
              </div>
              <div className="project-workspace" data-view={tab}>
              <div className="ideas-pane">
                <IdeasViewer key={feedVersion} content={rankedFeed}
                  analysis={project.discovery.analyses} savedIds={project.savedContentIds} error={error}
                  feedback={feedback} onReaction={react} retry={() => void discover(project, project.intent, project.preferences, true)} edit={() => editPreferences(project)}
                  plan={plan} stages={discoveryStages} notice={liveAvailability?.message} enabled={tab === "discovery"}
                  paused={!!reality || refining} clusters={project.discovery.clusters} openOutcome={() => setView("outcome")} />
              </div>
              <div className="artifact-pane stack">
                {error && <p className="panel" role="alert">{error}</p>}
                {refreshStatus && <p className="muted" role={refreshStatus.error ? "alert" : "status"}>{refreshStatus.text}</p>}
                {project.outcome ? <OutcomeBoard outcome={project.outcome} content={project.discovery.content}
                  change={(outcome) => updateOutcome(project.id, outcome)} requestAlternative={(id) => react("alternatives", id)}
                  refresh={() => refreshOutcome(project)} refine={() => editPreferences(project)} />
                  : <section className="panel empty-state stack">
                    <h2 className="section-heading">Your {outcomeLabels[project.intent.outcomeType].toLowerCase()} starts here.</h2>
                    <p className="muted">{buildError ?? "No outcome has been created yet. Start a blank board and add ideas you want to keep."}</p>
                    {!!project.discovery.content.length && <button type="button" className="pill" onClick={() => refreshOutcome(project)}>Refresh outcome</button>}
                    <button type="button" className="pill primary" onClick={() => updateOutcome(project.id, {
                      id: crypto.randomUUID(), title: project.title, type: project.intent.outcomeType,
                      sections: [{ id: crypto.randomUUID(), title: labelsFor(project.intent.domain).collection, items: [], supportingContentIds: [] }],
                    })}><Plus size={17} /> Start a blank board</button>
                  </section>}
              </div>
              </div>
            </>}
          </>}
        </motion.main>}
      {reality && <RealityCheckDrawer state={reality.state} retry={() => void openReality(reality.id)}
        close={() => { pendingReality.current?.abort(); setReality(null); }} />}
      </div>
    </MotionConfig>
  );
}
