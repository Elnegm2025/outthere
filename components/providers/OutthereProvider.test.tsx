import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROFILE_STORAGE_KEY, PROFILE_SCHEMA_VERSION } from "../../lib/projects/profile";
import { createProjectFromIntent, projectStore, PROJECTS_STORAGE_KEY, PROJECTS_SCHEMA_VERSION } from "../../lib/projects/store";
import { interpretIntentSync } from "../../lib/intent/interpreter";
import { OutthereProvider, useOutthere } from "./OutthereProvider";

function providerActions() {
  let actions: ReturnType<typeof useOutthere> | undefined;
  function ReadActions() {
    actions = useOutthere();
    return null;
  }
  renderToStaticMarkup(<OutthereProvider><ReadActions /></OutthereProvider>);
  if (!actions) throw new Error("Provider actions were not rendered.");
  return actions;
}

afterEach(() => vi.unstubAllGlobals());

describe("profile persistence", () => {
  it("reports success for profile saves and onboarding with initially empty storage", () => {
    let raw: string | null = null;
    vi.stubGlobal("window", { localStorage: {
      getItem: () => raw,
      setItem: (key: string, value: string) => { expect(key).toBe(PROFILE_STORAGE_KEY); raw = value; },
    } });
    const { setProfile, completeOnboarding } = providerActions();

    expect(setProfile({ preferredLanguage: "it" })).toBe(true);
    expect(completeOnboarding()).toBe(true);
    expect(JSON.parse(raw ?? "null")).toMatchObject({
      version: PROFILE_SCHEMA_VERSION, profile: { preferredLanguage: "it", onboardingCompleted: true },
    });
  });

  it("reports failed writes and retains both changes in memory for a later save", () => {
    const previous = { version: PROFILE_SCHEMA_VERSION, profile: { budgetPreference: "moderate" } };
    let raw = JSON.stringify(previous);
    const setItem = vi.fn<(key: string, value: string) => void>(() => { throw new Error("Storage unavailable"); });
    vi.stubGlobal("window", { localStorage: { getItem: () => raw, setItem } });
    const { setProfile, completeOnboarding } = providerActions();

    expect(setProfile({ preferredLanguage: "ar" })).toBe(false);
    expect(completeOnboarding({ interests: ["Travel"] })).toBe(false);
    expect(JSON.parse(raw)).toEqual(previous);

    setItem.mockImplementation((_key, value) => { raw = value; });
    expect(setProfile({ discoveryStyle: "deep_research" })).toBe(true);
    expect(JSON.parse(raw)).toMatchObject({
      version: PROFILE_SCHEMA_VERSION, profile: {
        budgetPreference: "moderate", preferredLanguage: "ar", onboardingCompleted: true, interests: ["Travel"], discoveryStyle: "deep_research",
      },
    });
  });
});

describe("project persistence", () => {
  it("uses the shared project store for creation, reactions, explicit unsave, and deletion", () => {
    let raw: string | null = null;
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => { expect(key).toBe(PROJECTS_STORAGE_KEY); return raw; },
      setItem: (key: string, value: string) => { expect(key).toBe(PROJECTS_STORAGE_KEY); raw = value; },
    } });
    const { createOrUpdateProject, reactToContent, deleteProject } = providerActions();
    const { intent } = interpretIntentSync({ rawIntent: "Plan 5 days in Bali" });
    const project = createProjectFromIntent(intent);
    const save = { id: "save", type: "save" as const, contentId: "source", createdAt: "2026-01-01" };

    expect(reactToContent(project.id, save)).toBeUndefined();
    createOrUpdateProject(project);
    expect(JSON.parse(raw ?? "null")).toMatchObject({ version: PROJECTS_SCHEMA_VERSION });
    reactToContent(project.id, save);
    expect(projectStore.get(project.id)?.savedContentIds).toEqual(["source"]);
    const unsave = { ...save, id: "unsave", note: "unsave" };
    reactToContent(project.id, unsave);
    reactToContent(project.id, { ...unsave, id: "unsave-again" });
    expect(projectStore.get(project.id)).toMatchObject({ savedContentIds: [], reactions: expect.arrayContaining([unsave]) });

    deleteProject(project.id);
    expect(projectStore.list()).toEqual([]);
  });
});
