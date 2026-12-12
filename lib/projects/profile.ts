export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type DiscoveryStyle = "visual_first" | "balanced" | "deep_research" | "fast_picks";

export type UserProfilePreferences = {
  interests: string[];
  discoveryStyle: DiscoveryStyle;
  preferredLanguage: string;
  favoriteCategories: string[];
  budgetPreference?: "budget" | "moderate" | "elevated" | "luxury";
  onboardingCompleted: boolean;
  updatedAt: string;
};

export type ProfileStore = {
  get(): UserProfilePreferences;
  save(profile: UserProfilePreferences): void;
  update(patch: Partial<Omit<UserProfilePreferences, "updatedAt">>): UserProfilePreferences;
  reset(): UserProfilePreferences;
};

export const PROFILE_STORAGE_KEY = "outthere.profile";
export const PROFILE_SCHEMA_VERSION = 1;

type StoredProfileEnvelope = {
  version: number;
  profile: UserProfilePreferences;
};

export function createDefaultProfile(): UserProfilePreferences {
  return {
    interests: [],
    discoveryStyle: "visual_first",
    preferredLanguage: "en",
    favoriteCategories: [],
    onboardingCompleted: false,
    updatedAt: new Date(0).toISOString(),
  };
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeProfile(raw: unknown): UserProfilePreferences {
  const defaults = createDefaultProfile();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;

  const validStyles: DiscoveryStyle[] = ["visual_first", "balanced", "deep_research", "fast_picks"];
  const discoveryStyle =
    typeof obj.discoveryStyle === "string" && validStyles.includes(obj.discoveryStyle as DiscoveryStyle)
      ? (obj.discoveryStyle as DiscoveryStyle)
      : defaults.discoveryStyle;

  const validBudgets = ["budget", "moderate", "elevated", "luxury"] as const;
  const budgetPreference =
    typeof obj.budgetPreference === "string" &&
    (validBudgets as readonly string[]).includes(obj.budgetPreference)
      ? (obj.budgetPreference as UserProfilePreferences["budgetPreference"])
      : undefined;

  return {
    interests: Array.isArray(obj.interests)
      ? obj.interests.filter((v): v is string => typeof v === "string")
      : defaults.interests,
    discoveryStyle,
    preferredLanguage:
      typeof obj.preferredLanguage === "string" && obj.preferredLanguage.trim().length > 0
        ? obj.preferredLanguage.trim()
        : defaults.preferredLanguage,
    favoriteCategories: Array.isArray(obj.favoriteCategories)
      ? obj.favoriteCategories.filter((v): v is string => typeof v === "string")
      : defaults.favoriteCategories,
    budgetPreference,
    onboardingCompleted: Boolean(obj.onboardingCompleted),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.length > 0
        ? obj.updatedAt
        : defaults.updatedAt,
  };
}

export function createProfileStore(storageOverride?: StorageLike | null): ProfileStore {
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

  return {
    get() {
      const storage = resolveStorage();
      const raw = storage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return createDefaultProfile();
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && "profile" in parsed) {
          return normalizeProfile((parsed as StoredProfileEnvelope).profile);
        }
        return normalizeProfile(parsed);
      } catch {
        return createDefaultProfile();
      }
    },

    save(profile) {
      const storage = resolveStorage();
      const normalized = normalizeProfile({
        ...profile,
        updatedAt: profile.updatedAt || new Date().toISOString(),
      });
      const envelope: StoredProfileEnvelope = {
        version: PROFILE_SCHEMA_VERSION,
        profile: normalized,
      };
      storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(envelope));
    },

    update(patch) {
      const current = this.get();
      const next: UserProfilePreferences = {
        ...current,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      this.save(next);
      return next;
    },

    reset() {
      const storage = resolveStorage();
      storage.removeItem(PROFILE_STORAGE_KEY);
      return createDefaultProfile();
    },
  };
}

export const profileStore: ProfileStore = createProfileStore();
