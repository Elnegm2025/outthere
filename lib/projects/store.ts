import type {
  DiscoveryResult,
  Intent,
  PreferenceValues,
  Project,
  ProjectStore,
} from "../contracts";
import { slugify } from "../intent/domains";
import type { StorageLike, UserProfilePreferences } from "./profile";

export const PROJECTS_STORAGE_KEY = "outthere.projects";
export const PROJECTS_SCHEMA_VERSION = 2;

export type StoredProjectsEnvelope = {
  version: number;
  projects: Project[];
};

const EMPTY_DISCOVERY: DiscoveryResult = {
  content: [],
  analyses: [],
  clusters: [],
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id.trim()) return null;
  if (!obj.intent || typeof obj.intent !== "object") return null;

  const intentObj = obj.intent as Record<string, unknown>;
  if (typeof intentObj.rawIntent !== "string" || typeof intentObj.goal !== "string") {
    return null;
  }

  const discoveryRaw =
    obj.discovery && typeof obj.discovery === "object"
      ? (obj.discovery as Record<string, unknown>)
      : {};

  const discovery: DiscoveryResult = {
    content: Array.isArray(discoveryRaw.content) ? discoveryRaw.content : [],
    analyses: Array.isArray(discoveryRaw.analyses) ? discoveryRaw.analyses : [],
    clusters: Array.isArray(discoveryRaw.clusters) ? discoveryRaw.clusters : [],
  };

  const now = new Date().toISOString();
  const createdAt = typeof obj.createdAt === "string" && obj.createdAt ? obj.createdAt : now;
  const updatedAt = typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : createdAt;

  return {
    id: obj.id,
    title: typeof obj.title === "string" && obj.title.trim() ? obj.title : intentObj.goal,
    intent: {
      rawIntent: intentObj.rawIntent,
      goal: intentObj.goal,
      domain: typeof intentObj.domain === "string" ? intentObj.domain : "action_plan",
      context: typeof intentObj.context === "string" ? intentObj.context : undefined,
      constraints:
        intentObj.constraints && typeof intentObj.constraints === "object"
          ? (intentObj.constraints as PreferenceValues)
          : {},
      preferences:
        intentObj.preferences && typeof intentObj.preferences === "object"
          ? (intentObj.preferences as PreferenceValues)
          : {},
      discoveryTasks: Array.isArray(intentObj.discoveryTasks) ? intentObj.discoveryTasks : [],
      outcomeType:
        typeof intentObj.outcomeType === "string"
          ? (intentObj.outcomeType as Intent["outcomeType"])
          : "action_plan",
      confidence: typeof intentObj.confidence === "number" ? intentObj.confidence : 0.5,
      clarifications: Array.isArray(intentObj.clarifications) ? intentObj.clarifications : [],
    },
    preferences:
      obj.preferences && typeof obj.preferences === "object"
        ? (obj.preferences as PreferenceValues)
        : {},
    discovery,
    reactions: Array.isArray(obj.reactions) ? obj.reactions : [],
    savedContentIds: Array.isArray(obj.savedContentIds)
      ? obj.savedContentIds.filter((id): id is string => typeof id === "string")
      : [],
    outcome: obj.outcome && typeof obj.outcome === "object" ? (obj.outcome as Project["outcome"]) : null,
    createdAt,
    updatedAt,
  };
}

/**
 * Migrates v0 (bare Project[]), v1 ({ version: 1, projects }), or v2 envelopes
 * into the current versioned schema without losing project data.
 */
export function migrateProjectsEnvelope(parsed: unknown): StoredProjectsEnvelope {
  if (Array.isArray(parsed)) {
    // v0 legacy bare array
    const projects = parsed
      .map(normalizeProject)
      .filter((p): p is Project => p !== null);
    return { version: PROJECTS_SCHEMA_VERSION, projects };
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const rawList = Array.isArray(obj.projects) ? obj.projects : [];
    const projects = rawList
      .map(normalizeProject)
      .filter((p): p is Project => p !== null);
    return { version: PROJECTS_SCHEMA_VERSION, projects };
  }

  return { version: PROJECTS_SCHEMA_VERSION, projects: [] };
}

export function createProjectStore(storageOverride?: StorageLike | null): ProjectStore {
  const memoryFallback = new Map<string, string>();
  const resolveStorage = (): StorageLike => {
    if (storageOverride !== undefined && storageOverride !== null) return storageOverride;
    const browser = getBrowserStorage();
    if (browser) return browser;
    return {
      getItem: (key) => memoryFallback.get(key) ?? null,
      setItem: (key, value) => {
        memoryFallback.set(key, value);
      },
      removeItem: (key) => {
        memoryFallback.delete(key);
      },
    };
  };

  function readAll(): Project[] {
    const storage = resolveStorage();
    const raw = storage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      const migrated = migrateProjectsEnvelope(parsed);
      // Persist upgraded schema if it was an older version
      const parsedVersion =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>).version
          : 0;
      if (parsedVersion !== PROJECTS_SCHEMA_VERSION) {
        storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(migrated));
      }
      return migrated.projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return [];
    }
  }

  function writeAll(projects: Project[]): void {
    const storage = resolveStorage();
    const envelope: StoredProjectsEnvelope = {
      version: PROJECTS_SCHEMA_VERSION,
      projects,
    };
    storage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(envelope));
  }

  return {
    list() {
      return clone(readAll());
    },
    get(id) {
      const found = readAll().find((p) => p.id === id);
      return found ? clone(found) : null;
    },
    save(project) {
      const existing = readAll();
      const now = new Date().toISOString();
      const record: Project = clone({
        ...project,
        updatedAt: project.updatedAt || now,
        createdAt: project.createdAt || now,
      });
      const idx = existing.findIndex((p) => p.id === record.id);
      if (idx >= 0) {
        existing[idx] = record;
      } else {
        existing.unshift(record);
      }
      writeAll(existing);
    },
    remove(id) {
      const existing = readAll().filter((p) => p.id !== id);
      writeAll(existing);
    },
  };
}

export function suggestProjectTitle(intent: Intent): string {
  switch (intent.domain) {
    case "travel": {
      const dest = typeof intent.constraints.destination === "string" ? intent.constraints.destination : null;
      return dest ? `My ${dest} Escape` : intent.goal;
    }
    case "interior_design": {
      const aesthetics = Array.isArray(intent.preferences.aesthetics) ? intent.preferences.aesthetics : [];
      const style = typeof aesthetics[0] === "string" ? aesthetics[0].replace(/_/g, " ") : "";
      const styleTitle = style ? `${style.charAt(0).toUpperCase() + style.slice(1)} ` : "";
      return `${styleTitle}Apartment Transformation`;
    }
    case "experience": {
      const occasion =
        typeof intent.constraints.occasion === "string"
          ? intent.constraints.occasion.replace(/_/g, " ")
          : "experience";
      const occasionTitle = occasion
        .split(" ")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      return `${occasionTitle} Plan`;
    }
    case "fashion":
      return "My New Wardrobe";
    case "food_cooking": {
      const cuisine = typeof intent.constraints.cuisine === "string" ? intent.constraints.cuisine : null;
      return cuisine ? `${cuisine} Cooking Journey` : "Culinary Journey";
    }
    case "product_comparison": {
      const category = typeof intent.constraints.category === "string" ? intent.constraints.category : null;
      return category ? `${category} Comparison` : "Product Comparison";
    }
    case "business_opportunity":
      return "Market Opportunity Board";
    default:
      return intent.goal;
  }
}

export function createProjectFromIntent(
  intent: Intent,
  preferences: PreferenceValues = {},
  profile?: UserProfilePreferences,
): Project {
  const now = new Date().toISOString();
  const mergedPreferences: PreferenceValues = {
    ...(profile?.budgetPreference ? { budget: profile.budgetPreference } : {}),
    ...intent.constraints,
    ...intent.preferences,
    ...preferences,
  };

  const id = `proj-${slugify(intent.domain)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    title: suggestProjectTitle(intent),
    intent,
    preferences: mergedPreferences,
    discovery: clone(EMPTY_DISCOVERY),
    reactions: [],
    savedContentIds: [],
    outcome: null,
    createdAt: now,
    updatedAt: now,
  };
}

export const projectStore: ProjectStore = createProjectStore();
