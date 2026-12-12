"use client";

import { createContext, useContext, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import type { Outcome, Project, Reaction } from "@/lib/contracts";
import {
  createDefaultProfile, createProfileStore, createProjectStore, profileStore, projectStore,
  PROFILE_STORAGE_KEY, PROJECTS_STORAGE_KEY,
} from "../../lib/projects";
import type { StorageLike, UserProfilePreferences } from "../../lib/projects";
import { applyReaction } from "../../lib/ranking/reactions";
import { themeFor } from "../lib/themes";

export type Profile = UserProfilePreferences;

const defaultProfile = createDefaultProfile();
const emptyProjects: Project[] = [];
const listeners = new Set<() => void>();
let profileSnapshot: Profile | undefined;
let projectsSnapshot: Project[] | undefined;

function sessionStorageAdapter(): StorageLike {
  const records = new Map<string, string>();
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => { records.set(key, value); },
    removeItem: (key) => { records.delete(key); },
  };
}

let sessionProfile: ReturnType<typeof createProfileStore> | undefined;
let sessionProjects: ReturnType<typeof createProjectStore> | undefined;

function getProfile() {
  if (!profileSnapshot) {
    try { profileSnapshot = (sessionProfile ?? profileStore).get(); }
    catch { profileSnapshot = defaultProfile; }
  }
  return profileSnapshot;
}

function getProjects() {
  if (!projectsSnapshot) {
    try { projectsSnapshot = (sessionProjects ?? projectStore).list(); }
    catch { projectsSnapshot = emptyProjects; }
  }
  return projectsSnapshot;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function sync(event: StorageEvent) {
  if (!sessionProfile && (event.key === PROFILE_STORAGE_KEY || event.key === null)) profileSnapshot = undefined;
  if (!sessionProjects && (event.key === PROJECTS_STORAGE_KEY || event.key === null)) projectsSnapshot = undefined;
  notify();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", sync);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", sync);
  };
}

function browserStorageAvailable() {
  try { return typeof window !== "undefined" && !!window.localStorage; }
  catch { return false; }
}

function writeProject(write: (store: typeof projectStore) => void) {
  try {
    write(sessionProjects ?? projectStore);
  } catch {
    const previous = getProjects();
    sessionProjects = createProjectStore(sessionStorageAdapter());
    for (const project of previous) sessionProjects.save(project);
    write(sessionProjects);
  }
  projectsSnapshot = undefined;
  notify();
}

function createOrUpdateProject(project: Project) {
  const updated = { ...project, updatedAt: new Date().toISOString() };
  writeProject((store) => store.save(updated));
  return updated;
}

function changeProject(id: string, change: (project: Project) => Project) {
  const project = getProjects().find((item) => item.id === id);
  return project ? createOrUpdateProject(change(project)) : undefined;
}

function reactToContent(projectId: string, reaction: Reaction) {
  return changeProject(projectId, (project) => applyReaction(project, reaction));
}

function updateOutcome(projectId: string, outcome: Outcome | null) {
  changeProject(projectId, (project) => ({ ...project, outcome }));
}

function setProfile(patch: Partial<Omit<Profile, "updatedAt">>): boolean {
  const next = { ...getProfile(), ...patch, updatedAt: new Date().toISOString() };
  let persisted = false;
  try {
    if (browserStorageAvailable()) {
      profileStore.save(next);
      sessionProfile = undefined;
      persisted = true;
    }
  } catch { /* Keep working for the current session when the browser rejects a write. */ }
  if (!persisted) {
    sessionProfile ??= createProfileStore(sessionStorageAdapter());
    sessionProfile.save(next);
  }
  profileSnapshot = undefined;
  notify();
  return persisted;
}

function completeOnboarding(profile?: Partial<Profile>) {
  return setProfile({ ...profile, onboardingCompleted: true });
}

const ready = () => true;
const notReady = () => false;
const noopSubscribe = () => () => {};

type OutthereContextValue = {
  hydrated: boolean;
  profile: Profile;
  projects: Project[];
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  createOrUpdateProject: typeof createOrUpdateProject;
  changeProject: typeof changeProject;
  deleteProject: (id: string) => void;
  reactToContent: typeof reactToContent;
  updateOutcome: typeof updateOutcome;
  setProfile: typeof setProfile;
  completeOnboarding: typeof completeOnboarding;
};

const OutthereContext = createContext<OutthereContextValue | null>(null);

export function OutthereProvider({ children }: { children: ReactNode }) {
  const profile = useSyncExternalStore(subscribe, getProfile, () => defaultProfile);
  const projects = useSyncExternalStore(subscribe, getProjects, () => emptyProjects);
  const hydrated = useSyncExternalStore(noopSubscribe, ready, notReady);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const active = projects.find((project) => project.id === activeProjectId);
  const activeTheme = themeFor(active?.intent.domain ?? "");

  function deleteProject(id: string) {
    writeProject((store) => store.remove(id));
    setActiveProjectId((current) => current === id ? null : current);
  }

  return (
    <OutthereContext.Provider value={{
      hydrated, profile, projects, activeProjectId, setActiveProjectId, createOrUpdateProject, changeProject, deleteProject,
      reactToContent, updateOutcome, setProfile, completeOnboarding,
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
