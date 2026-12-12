"use client";

import { createContext, useContext, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import type { Outcome, Project, Reaction } from "@/lib/contracts";
import { themeFor } from "../lib/themes";

export type Profile = {
  onboarded: boolean;
  interests: string[];
  discoveryStyle: string;
  language: string;
  budget: string;
};

const defaultProfile: Profile = { onboarded: false, interests: [], discoveryStyle: "", language: "", budget: "" };
const emptyProjects: Project[] = [];
const profileKey = "outthere:profile:v1";
const projectsKey = "outthere:projects:v1";

function browserStore<T>(key: string, fallback: T, parse: (value: unknown) => T) {
  let previousRaw: string | null | undefined;
  let value = fallback;
  const listeners = new Set<() => void>();
  function read() {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== previousRaw) {
        previousRaw = raw;
        value = fallback;
        if (raw !== null) value = parse(JSON.parse(raw));
      }
    } catch { /* Browser storage can be disabled or malformed. */ }
    return value;
  }
  return {
    read,
    server: () => fallback,
    subscribe(listener: () => void) {
      listeners.add(listener);
      function sync(event: StorageEvent) {
        if (event.key === key || event.key === null) listener();
      }
      window.addEventListener("storage", sync);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", sync);
      };
    },
    update(change: (value: T) => T): boolean {
      value = change(read());
      let persisted = false;
      try {
        const raw = JSON.stringify(value);
        localStorage.setItem(key, raw);
        previousRaw = raw;
        persisted = true;
      } catch { /* Keep the in-memory value if persistence is unavailable. */ }
      listeners.forEach((listener) => listener());
      return persisted;
    },
  };
}

const profiles = browserStore(profileKey, defaultProfile, (value) => {
  if (!value || typeof value !== "object") return defaultProfile;
  const stored = value as Partial<Profile>;
  return {
    onboarded: stored.onboarded === true,
    interests: Array.isArray(stored.interests) ? stored.interests.filter((item) => typeof item === "string") : [],
    discoveryStyle: typeof stored.discoveryStyle === "string" ? stored.discoveryStyle : "",
    language: typeof stored.language === "string" ? stored.language : "",
    budget: typeof stored.budget === "string" ? stored.budget : "",
  };
});
const projectsStore = browserStore<Project[]>(projectsKey, emptyProjects, (value) => Array.isArray(value) ? value : emptyProjects);
const ready = () => true;
const notReady = () => false;
const noopSubscribe = () => () => {};

function createOrUpdateProject(project: Project) {
  projectsStore.update((items) => {
    const existing = items.find((item) => item.id === project.id);
    const updated = { ...project, createdAt: existing?.createdAt ?? project.createdAt, updatedAt: new Date().toISOString() };
    return existing ? items.map((item) => item.id === project.id ? updated : item) : [updated, ...items];
  });
}

function changeProject(id: string, change: (project: Project) => Project) {
  projectsStore.update((items) => items.map((item) => item.id === id ? { ...change(item), updatedAt: new Date().toISOString() } : item));
}

function addReaction(projectId: string, reaction: Reaction) {
  changeProject(projectId, (project) => ({ ...project, reactions: [...project.reactions, reaction] }));
}

function toggleSaveContent(projectId: string, contentId: string) {
  changeProject(projectId, (project) => ({
    ...project,
    savedContentIds: project.savedContentIds.includes(contentId)
      ? project.savedContentIds.filter((id) => id !== contentId)
      : [...project.savedContentIds, contentId],
  }));
}

function updateOutcome(projectId: string, outcome: Outcome | null) {
  changeProject(projectId, (project) => ({ ...project, outcome }));
}

function setProfile(profile: Partial<Profile>) {
  return profiles.update((previous) => ({ ...previous, ...profile }));
}

function completeOnboarding(profile?: Partial<Profile>) {
  return setProfile({ ...profile, onboarded: true });
}

type OutthereContextValue = {
  hydrated: boolean;
  profile: Profile;
  projects: Project[];
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  createOrUpdateProject: typeof createOrUpdateProject;
  changeProject: typeof changeProject;
  deleteProject: (id: string) => void;
  addReaction: typeof addReaction;
  toggleSaveContent: typeof toggleSaveContent;
  updateOutcome: typeof updateOutcome;
  setProfile: typeof setProfile;
  completeOnboarding: typeof completeOnboarding;
};

const OutthereContext = createContext<OutthereContextValue | null>(null);

export function OutthereProvider({ children }: { children: ReactNode }) {
  const profile = useSyncExternalStore(profiles.subscribe, profiles.read, profiles.server);
  const projects = useSyncExternalStore(projectsStore.subscribe, projectsStore.read, projectsStore.server);
  const hydrated = useSyncExternalStore(noopSubscribe, ready, notReady);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const active = projects.find((project) => project.id === activeProjectId);
  const activeTheme = themeFor(active?.intent.domain ?? "");

  function deleteProject(id: string) {
    projectsStore.update((items) => items.filter((project) => project.id !== id));
    setActiveProjectId((current) => current === id ? null : current);
  }

  return (
    <OutthereContext.Provider value={{
      hydrated, profile, projects, activeProjectId, setActiveProjectId, createOrUpdateProject, changeProject, deleteProject,
      addReaction, toggleSaveContent, updateOutcome, setProfile, completeOnboarding,
    }}>
      <div className="app-shell" data-theme={activeTheme}>{children}</div>
    </OutthereContext.Provider>
  );
}

export function useOutthere() {
  const context = useContext(OutthereContext);
  if (!context) throw new Error("useOutthere must be used within OutthereProvider.");
  return context;
}
