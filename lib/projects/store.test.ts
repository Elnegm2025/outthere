import { describe, expect, it } from "vitest";
import { interpretIntentSync } from "../intent/interpreter";
import { createProfileStore, type StorageLike } from "./profile";
import {
  createProjectFromIntent,
  createProjectStore,
  PROJECTS_SCHEMA_VERSION,
  PROJECTS_STORAGE_KEY,
} from "./store";

function createMemoryStorage(): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("projectStore and profileStore", () => {
  it("persists projects with discovery content, reactions, and outcomes across reloads", () => {
    const storage = createMemoryStorage();
    const storeA = createProjectStore(storage);

    const { intent } = interpretIntentSync({ rawIntent: "I want five days in Bali focused on food" });
    const project = createProjectFromIntent(intent);
    project.savedContentIds = ["cnt_1"];
    storeA.save(project);

    // Simulate reload with a fresh store instance over the same storage
    const storeB = createProjectStore(storage);
    const loaded = storeB.get(project.id);
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe("My Bali Escape");
    expect(loaded?.savedContentIds).toEqual(["cnt_1"]);

    storeB.remove(project.id);
    expect(storeB.list()).toHaveLength(0);
  });

  it("migrates legacy v0 bare array payloads to current schema version and recovers from corrupt JSON", () => {
    const storage = createMemoryStorage();
    const { intent } = interpretIntentSync({ rawIntent: "I want to redesign my apartment in Japandi style" });

    // Legacy v0 payload (bare array, missing savedContentIds and discovery.clusters)
    storage.setItem(
      PROJECTS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "legacy-1",
          title: "Old Apartment Project",
          intent,
          preferences: {},
          discovery: { content: [] },
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ]),
    );

    const store = createProjectStore(storage);
    const list = store.list();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("legacy-1");
    expect(list[0].savedContentIds).toEqual([]);
    expect(list[0].discovery.clusters).toEqual([]);

    const persisted = JSON.parse(storage.getItem(PROJECTS_STORAGE_KEY)!);
    expect(persisted.version).toBe(PROJECTS_SCHEMA_VERSION);

    // Corrupt JSON fails safely
    storage.setItem(PROJECTS_STORAGE_KEY, "{not-valid-json");
    expect(store.list()).toEqual([]);
  });

  it("stores cross-project profile preferences and applies defaults without overriding project constraints", () => {
    const storage = createMemoryStorage();
    const profiles = createProfileStore(storage);

    const updated = profiles.update({
      interests: ["interior_design", "food"],
      budgetPreference: "moderate",
      onboardingCompleted: true,
    });
    expect(updated.onboardingCompleted).toBe(true);
    expect(profiles.get().budgetPreference).toBe("moderate");

    const { intent: noBudgetIntent } = interpretIntentSync({ rawIntent: "I want to plan a date night" });
    const projA = createProjectFromIntent(noBudgetIntent, {}, profiles.get());
    expect(projA.preferences.budget).toBe("moderate");

    const { intent: luxuryIntent } = interpretIntentSync({ rawIntent: "I want a luxury date night" });
    const projB = createProjectFromIntent(luxuryIntent, {}, profiles.get());
    expect(projB.preferences.budget).toBe("luxury");
  });
});
