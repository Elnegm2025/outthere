import type {
  Clarification,
  DiscoveryTask,
  OutcomeType,
  PreferenceControl,
  PreferenceOption,
  PreferenceSchema,
  PreferenceValue,
  PreferenceValues,
} from "../contracts";
import { hasPreferenceValue } from "./values";

export type ExtractedEntities = {
  constraints: PreferenceValues;
  preferences: PreferenceValues;
  subject: string;
  keywords: string[];
  context?: string;
};

export type DomainDefinition = {
  id: string;
  label: string;
  outcomeType: OutcomeType;
  keywords: string[];
  phrases: string[];
  extract: (rawIntent: string, normalized: string) => ExtractedEntities;
  buildPreferenceSchema: (extracted: ExtractedEntities, merged: PreferenceValues) => PreferenceSchema;
  buildClarifications: (extracted: ExtractedEntities, merged: PreferenceValues) => Clarification[];
  buildDiscoveryTasks: (
    rawIntent: string,
    extracted: ExtractedEntities,
    merged: PreferenceValues,
  ) => DiscoveryTask[];
};

const STOP_WORDS = new Set([
  "i",
  "me",
  "my",
  "we",
  "our",
  "want",
  "wants",
  "need",
  "looking",
  "for",
  "to",
  "a",
  "an",
  "the",
  "in",
  "on",
  "at",
  "of",
  "with",
  "and",
  "or",
  "that",
  "this",
  "some",
  "really",
  "very",
  "help",
  "plan",
  "find",
  "get",
  "make",
  "do",
  "about",
  "into",
  "from",
  "how",
  "can",
  "would",
  "like",
  "something",
  "things",
  "ideas",
  "best",
  "good",
  "great",
  "focused",
  "focus",
]);

export function tokenizeMeaningful(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function titleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fourteen: 14,
};

const TRAVEL_TIMING = new Set([
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "spring", "summer", "autumn", "fall", "winter",
]);

function extractDurationDays(normalized: string): number | undefined {
  const numericMatch = normalized.match(/\b(\d{1,2})[\s-]*(?:days?|nights?)\b/);
  if (numericMatch) {
    const parsed = Number.parseInt(numericMatch[1], 10);
    if (parsed >= 1 && parsed <= 60) return parsed;
  }
  const wordMatch = normalized.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen)[\s-]*(?:days?|nights?)\b/,
  );
  if (wordMatch) {
    return NUMBER_WORDS[wordMatch[1]];
  }
  if (/\blong weekend\b/.test(normalized)) return 3;
  if (/\bweekend\b/.test(normalized)) return 2;
  if (/\btwo weeks?\b|\b2 weeks?\b/.test(normalized)) return 14;
  if (/\ba week\b|\bone week\b|\b1 week\b/.test(normalized)) return 7;
  return undefined;
}

const USD_PER_CURRENCY: Record<string, number> = {
  AED: 1 / 3.6725, USD: 1, EUR: 1.1, GBP: 1.3, JPY: 0.007,
  $: 1, "€": 1.1, "£": 1.3, "¥": 0.007,
};
const currency = String.raw`\b(?:AED|USD|EUR|GBP|JPY)\b|[$€£¥]`;
const amountPattern = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const moneyPattern = new RegExp(
  `(${currency})\\s*(${amountPattern})|(?<![\\w,.])(${amountPattern})\\s*(${currency})`, "gi",
);

export function extractMoneyConstraints(text: string): PreferenceValues {
  const constraints: PreferenceValues = {};
  const matches = [...text.matchAll(moneyPattern)];
  for (const [index, match] of matches.entries()) {
    const [budgetText, prefix, prefixAmount, suffixAmount, suffix] = match;
    const amount = Number((prefixAmount ?? suffixAmount).replace(/,/g, "")) * USD_PER_CURRENCY[(prefix ?? suffix).toUpperCase()];
    const previous = matches[index - 1];
    const before = text.slice(previous ? previous.index + previous[0].length : 0, match.index)
      .split(/[,;.!?]|\band\b/i).at(-1) ?? "";
    const after = text.slice(match.index + budgetText.length, matches[index + 1]?.index);
    const lodging = /\b(?:accommodation|lodging|hotels?)\s*(?:budget|costs?|allowance|rate)?\s*(?:of|is|are|at|under|up to|:)?\s*$/i.test(before)
      || /^\s*(?:for|on)\s+(?:(?:an?|the)\s+)?(?:accommodation|lodging|hotels?)\b/i.test(after)
      || /^\s*(?:per\s+night\b|\/\s*night\b|nightly\b)/i.test(after);
    const flight = /\b(?:flights?|airfare|plane tickets?)\s*(?:budget|costs?|allowance|price)?\s*(?:of|is|are|at|under|up to|:)?\s*$/i.test(before)
      || /^\s*(?:for|on)\s+(?:(?:an?|the)\s+)?(?:flights?|airfare|plane tickets?)\b/i.test(after);
    const key = lodging ? "accommodationBudget" : flight ? "flightBudget" : "budget";
    constraints[key] = amount <= 150 ? "budget" : amount <= 800 ? "moderate" : amount <= 2500 ? "elevated" : "luxury";
    constraints[`${key}Text`] = budgetText;
  }
  return constraints;
}

function extractBudget(normalized: string): string | undefined {
  if (/\b(cheap|budget|affordable|low[- ]cost|under \$|diy|thrift|frugal|inexpensive)\b/.test(normalized)) {
    return "budget";
  }
  if (/\b(luxury|high[- ]end|splurge|five[- ]star|5[- ]star|upscale|designer|premium)\b/.test(normalized)) {
    return "luxury";
  }
  if (/\b(mid[- ]range|moderate|reasonable|balanced)\b/.test(normalized)) {
    return "moderate";
  }
  return undefined;
}

function extractDestination(rawIntent: string): string | undefined {
  const knownDestinations = [
    "bali",
    "tokyo",
    "kyoto",
    "japan",
    "paris",
    "london",
    "rome",
    "italy",
    "amalfi",
    "lisbon",
    "portugal",
    "barcelona",
    "madrid",
    "spain",
    "seoul",
    "korea",
    "dubai",
    "thailand",
    "bangkok",
    "phuket",
    "iceland",
    "morocco",
    "marrakech",
    "mexico city",
    "tulum",
    "oaxaca",
    "new york",
    "nyc",
    "san francisco",
    "los angeles",
    "miami",
    "chicago",
    "austin",
    "greece",
    "santorini",
    "athens",
    "switzerland",
    "amsterdam",
    "berlin",
    "prague",
    "vienna",
    "singapore",
    "vietnam",
    "hanoi",
    "sydney",
    "cape town",
    "costa rica",
    "hawaii",
    "maui",
    "canggu",
    "ubud",
    "uluwatu",
  ];
  const lower = rawIntent.toLowerCase();

  // 1. Prefer a known destination explicitly targeted by a destination preposition ("to Rome", "in Bali", "visit Kyoto")
  for (const place of knownDestinations) {
    const escaped = place.replace(/\s+/g, "\\s+");
    const targetedRegex = new RegExp(
      `\\b(?:to|in|around|visit|visiting|trip to|travel to|days in|nights in|week in)\\s+${escaped}\\b`,
      "i",
    );
    if (targetedRegex.test(lower)) {
      return place === "nyc" ? "NYC" : titleCase(place);
    }
  }

  for (const [, candidate] of rawIntent.matchAll(
    /\b(?:to|in|around|visit|visiting)\s+([\p{Lu}][\p{L}'’-]*(?:\s+[\p{Lu}][\p{L}'’-]*){0,2})/gu,
  )) {
    const lowerCandidate = candidate.toLowerCase();
    if (!STOP_WORDS.has(lowerCandidate) && !TRAVEL_TIMING.has(lowerCandidate.split(/\s+/)[0])) return candidate;
  }

  // 2. Otherwise match a known destination that is not preceded by "from "
  for (const place of knownDestinations) {
    const escaped = place.replace(/\s+/g, "\\s+");
    const fromRegex = new RegExp(`\\bfrom\\s+${escaped}\\b`, "i");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower) && !fromRegex.test(lower)) {
      return place === "nyc" ? "NYC" : titleCase(place);
    }
  }

  return undefined;
}

function extractMatchedList(normalized: string, mapping: Record<string, RegExp>): string[] {
  const matches: string[] = [];
  for (const [key, pattern] of Object.entries(mapping)) {
    if (pattern.test(normalized)) {
      matches.push(key);
    }
  }
  return matches;
}

function hasValue(values: PreferenceValues, key: string): boolean {
  return hasPreferenceValue(values[key]);
}

function stringValue(values: PreferenceValues, key: string): string | undefined {
  const value = values[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function stringArrayValue(values: PreferenceValues, key: string): string[] {
  const value = values[key];
  if (Array.isArray(value)) return value.filter((v) => v.trim().length > 0);
  if (typeof value === "string" && value.trim().length > 0) return [value.trim()];
  return [];
}

function numberValue(values: PreferenceValues, key: string): number | undefined {
  const value = values[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

const BUDGET_OPTIONS: PreferenceOption[] = [
  { value: "budget", label: "Budget-friendly" },
  { value: "moderate", label: "Mid-range" },
  { value: "elevated", label: "Elevated" },
  { value: "luxury", label: "Splurge / Luxury" },
];

const travelDomain: DomainDefinition = {
  id: "travel",
  label: "Travel & Escapes",
  outcomeType: "itinerary",
  keywords: [
    "travel",
    "trip",
    "vacation",
    "holiday",
    "itinerary",
    "flight",
    "flights",
    "hotel",
    "hostel",
    "resort",
    "beach",
    "bali",
    "tokyo",
    "kyoto",
    "paris",
    "rome",
    "lisbon",
    "barcelona",
    "seoul",
    "bangkok",
    "tulum",
    "santorini",
    "ubud",
    "canggu",
    "uluwatu",
    "backpack",
    "getaway",
    "escape",
    "destination",
    "stay",
    "island",
  ],
  phrases: [
    "travel to",
    "trip to",
    "days in",
    "nights in",
    "week in",
    "vacation in",
    "visit ",
    "places to stay",
    "beach clubs",
  ],
  extract(rawIntent, normalized) {
    const destination = extractDestination(rawIntent);
    const durationDays = extractDurationDays(normalized);
    const budget = extractBudget(normalized);

    const interests = extractMatchedList(normalized, {
      nightlife: /\b(nightlife|clubs?|beach clubs?|bars?|party|cocktails?|rooftop)\b/,
      food: /\b(food|restaurants?|cafes?|coffee|dining|street food|eat|culinary|brunch)\b/,
      nature: /\b(nature|hiking|waterfalls?|jungle|beach(?! clubs?\b)|beaches|surf|surfing|ocean|scenic)\b/,
      culture: /\b(culture|temples?|museums?|history|local|markets?|architecture|live music)\b/,
      wellness: /\b(wellness|spa|yoga|retreat|relax|chill|slow)\b/,
      shopping: /\b(shopping|boutiques?|vintage|markets?)\b/,
    });

    const companions = /\bsolo\b/.test(normalized)
      ? "solo"
      : /\b(couple|partner|girlfriend|boyfriend|honeymoon|romantic)\b/.test(normalized)
        ? "couple"
        : /\b(friends|group|girls trip|boys trip|crew)\b/.test(normalized)
          ? "friends"
          : /\b(family|kids|children|parents)\b/.test(normalized)
            ? "family"
            : undefined;

    const constraints: PreferenceValues = {};
    if (destination) constraints.destination = destination;
    if (durationDays) constraints.durationDays = durationDays;
    if (budget) constraints.budget = budget;
    if (companions) constraints.companions = companions;

    const preferences: PreferenceValues = {};
    if (interests.length > 0) preferences.interests = interests;
    if (/\blive music\b/.test(normalized)) preferences.liveMusic = true;
    if (/\b(relaxed|slow pace|unhurried)\b/.test(normalized)) preferences.pace = "relaxed";
    if (/\b(packed|fast-paced|busy itinerary)\b/.test(normalized)) preferences.pace = "packed";

    return {
      constraints,
      preferences,
      subject: destination ?? "your trip",
      keywords: tokenizeMeaningful(rawIntent),
      context: destination
        ? `${durationDays ? `${durationDays}-day ` : ""}trip to ${destination}`
        : "travel discovery",
    };
  },
  buildPreferenceSchema() {
    const controls: PreferenceControl[] = [
      { id: "destination", label: "Destination", type: "text", placeholder: "e.g. Bali, Kyoto, Lisbon", required: true },
      { id: "durationDays", label: "Trip length", type: "number", min: 1, max: 30, step: 1, unit: "days" },
      { id: "budget", label: "Budget level", type: "select", options: BUDGET_OPTIONS },
      {
        id: "companions",
        label: "Traveling with",
        type: "select",
        options: [
          { value: "solo", label: "Solo" },
          { value: "couple", label: "Partner / Couple" },
          { value: "friends", label: "Friends" },
          { value: "family", label: "Family" },
        ],
      },
      {
        id: "interests",
        label: "Priorities",
        type: "multi_select",
        options: [
          { value: "food", label: "Food & Cafes" },
          { value: "nightlife", label: "Nightlife & Beach Clubs" },
          { value: "nature", label: "Nature & Beaches" },
          { value: "culture", label: "Culture & Neighborhoods" },
          { value: "wellness", label: "Wellness & Slow Pace" },
          { value: "shopping", label: "Local Shops & Markets" },
        ],
      },
      {
        id: "pace",
        label: "Daily pace",
        type: "select",
        options: [
          { value: "relaxed", label: "Relaxed" },
          { value: "balanced", label: "Balanced" },
          { value: "packed", label: "Packed" },
        ],
      },
    ];
    return { controls };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "durationDays")) {
      clarifications.push({
        id: "durationDays",
        question: "How long is your trip?",
        options: [
          { value: "3", label: "Long weekend (3 days)" },
          { value: "5", label: "5 days" },
          { value: "7", label: "1 week" },
          { value: "10", label: "10+ days" },
        ],
      });
    }
    if (!hasValue(merged, "interests")) {
      clarifications.push({
        id: "interests",
        question: "What kind of trip are you hoping for?",
        options: [
          { value: "food", label: "Food, cafes & local spots" },
          { value: "nightlife", label: "Nightlife & beach clubs" },
          { value: "nature", label: "Beaches, nature & scenery" },
          { value: "wellness", label: "Slow pace & wellness" },
        ],
      });
    }
    if (!hasValue(merged, "budget") && clarifications.length < 2) {
      clarifications.push({
        id: "budget",
        question: "What budget range feels right?",
        options: BUDGET_OPTIONS,
      });
    }
    return clarifications.slice(0, 3);
  },
  buildDiscoveryTasks(_rawIntent, extracted, merged) {
    const dest = stringValue(merged, "destination") ?? (extracted.subject !== "your trip" ? extracted.subject : "travel");
    const destLower = dest.toLowerCase();
    const interests = stringArrayValue(merged, "interests");
    const duration = numberValue(merged, "durationDays");
    const companions = stringValue(merged, "companions");
    const party = companions === "friends" ? " with friends" : companions === "family" ? " for families" : "";

    const tasks: DiscoveryTask[] = [
      {
        id: `travel-areas-${slugify(destLower)}`,
        label: `Areas to stay in ${dest}`,
        objective: `Compare real neighborhoods, hotels, and villas in ${dest} from creator walkthroughs.`,
        queries: [
          { strategy: "caption", text: `where to stay ${destLower}` },
          { strategy: "visual", text: `places to stay in ${dest}${party}${merged.accommodationBudgetText ? ` within ${merged.accommodationBudgetText}` : ""}` },
        ],
      },
    ];

    if (interests.includes("food") || interests.length === 0) {
      tasks.push({
        id: `travel-food-${slugify(destLower)}`,
        label: `Food & cafes in ${dest}`,
        objective: `Find authentic restaurants, cafes, and local food spots in ${dest}.`,
        queries: [
          { strategy: "caption", text: `${destLower} food guide` },
          { strategy: "visual", text: `local restaurant dishes and cafe interior in ${dest}` },
        ],
      });
    }

    if (interests.includes("nightlife")) {
      tasks.push({
        id: `travel-nightlife-${slugify(destLower)}`,
        label: `Nightlife & beach clubs in ${dest}`,
        objective: `Inspect real nightlife atmospheres, crowd levels, and sunset spots in ${dest}.`,
        queries: [
          { strategy: "caption", text: `${destLower} beach club` },
          { strategy: "caption", text: `${destLower} nightlife` },
          { strategy: "visual", text: `sunset beach club pool and rooftop bar atmosphere in ${dest}${party}` },
        ],
      });
    }

    if (interests.includes("nature") || interests.includes("wellness")) {
      tasks.push({
        id: `travel-nature-${slugify(destLower)}`,
        label: `Nature, beaches & day experiences in ${dest}`,
        objective: `Discover scenic spots, hidden beaches, and outdoor experiences in ${dest}.`,
        queries: [
          { strategy: "caption", text: `things to do ${destLower}` },
          { strategy: "visual", text: `scenic coastline waterfall or nature landscape in ${dest}` },
        ],
      });
    }

    if (interests.includes("culture") || interests.length === 0) {
      tasks.push({
        id: `travel-experiences-${slugify(destLower)}`,
        label: `${duration ? `${duration}-day ` : ""}creator itineraries in ${dest}`,
        objective: `See real creator day-by-day pacing and favorite experiences in ${dest}.`,
        queries: [
          { strategy: "caption", text: `${destLower} itinerary` },
          { strategy: "visual", text: merged.liveMusic ? `local live music performances and cultural venues in ${dest}` : `traveler exploring local streets markets and landmarks in ${dest}` },
        ],
      });
    }

    tasks.push({
      id: `travel-reality-${slugify(destLower)}`,
      label: `Practical drawbacks & alternatives in ${dest}`,
      objective: `Surface honest creator warnings about traffic, crowds, overrated spots, and better alternatives in ${dest}.`,
      queries: [
        { strategy: "caption", text: `${destLower} honest review` },
        { strategy: "caption", text: `${destLower} tips mistakes` },
      ],
    });

    return tasks;
  },
};

const interiorDesignDomain: DomainDefinition = {
  id: "interior_design",
  label: "Interior Design & Space",
  outcomeType: "mood_board",
  keywords: [
    "apartment",
    "redesign",
    "remodel",
    "renovate",
    "interior",
    "decor",
    "decorate",
    "room",
    "bedroom",
    "living",
    "kitchen",
    "bathroom",
    "studio",
    "furniture",
    "japandi",
    "minimalist",
    "scandinavian",
    "midcentury",
    "boho",
    "industrial",
    "lighting",
    "sofa",
    "couch",
    "rug",
    "storage",
    "makeover",
    "home",
    "renter",
  ],
  phrases: [
    "redesign my",
    "apartment makeover",
    "room makeover",
    "interior design",
    "living room",
    "small space",
    "japandi style",
    "home decor",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const room = /\b(living room|lounge)\b/.test(normalized)
      ? "living_room"
      : /\bbedroom\b/.test(normalized)
        ? "bedroom"
        : /\bkitchen\b/.test(normalized)
          ? "kitchen"
          : /\b(office|desk|workspace)\b/.test(normalized)
            ? "home_office"
            : /\bstudio\b/.test(normalized)
              ? "studio"
              : /\b(apartment|flat|whole home|house)\b/.test(normalized)
                ? "whole_apartment"
                : undefined;

    const aesthetics = extractMatchedList(normalized, {
      japandi: /\bjapandi\b/,
      warm_minimalism: /\bwarm[- ]minimal(?:ism|ist)?\b/,
      minimalist: /\b(minimal|minimalist|minimalism|clean)\b/,
      scandinavian: /\b(scandi|scandinavian|nordic)\b/,
      mid_century: /\b(mid[- ]?century|mcm)\b/,
      warm_modern: /\b(warm modern|organic modern|cozy modern|earthy)\b/,
      industrial: /\bindustrial\b/,
      boho: /\b(boho|bohemian|eclectic)\b/,
      wabi_sabi: /\bwabi[- ]?sabi\b/,
    });

    const spaceConstraint = /\b(small|tiny|compact|studio|narrow)\b/.test(normalized)
      ? "small_space"
      : /\b(open[- ]plan|spacious|loft)\b/.test(normalized)
        ? "open_plan"
        : undefined;

    const renterFriendly = /\b(rent|renter|rental|no drill|removable)\b/.test(normalized) ? true : undefined;

    const constraints: PreferenceValues = {};
    if (room) constraints.room = room;
    if (budget) constraints.budget = budget;
    if (spaceConstraint) constraints.spaceConstraint = spaceConstraint;
    if (renterFriendly !== undefined) constraints.renterFriendly = renterFriendly;

    const preferences: PreferenceValues = {};
    if (aesthetics.length > 0) preferences.aesthetics = aesthetics;
    if (/\bnatural materials\b/.test(normalized)) preferences.materials = ["natural materials"];

    const styleLabel = aesthetics.length > 0 ? titleCase(aesthetics[0].replace(/_/g, " ")) : "apartment";
    return {
      constraints,
      preferences,
      subject: `${styleLabel} space`,
      keywords: tokenizeMeaningful(rawIntent),
      context: `${styleLabel} ${room ? room.replace(/_/g, " ") : "interior"} redesign`,
    };
  },
  buildPreferenceSchema() {
    const controls: PreferenceControl[] = [
      {
        id: "room",
        label: "Space to transform",
        type: "select",
        required: true,
        options: [
          { value: "whole_apartment", label: "Whole apartment" },
          { value: "living_room", label: "Living room" },
          { value: "bedroom", label: "Bedroom" },
          { value: "studio", label: "Studio apartment" },
          { value: "kitchen", label: "Kitchen & dining" },
          { value: "home_office", label: "Home office" },
        ],
      },
      {
        id: "aesthetics",
        label: "Preferred aesthetics",
        type: "multi_select",
        options: [
          { value: "japandi", label: "Japandi" },
          { value: "warm_modern", label: "Warm / Organic Modern" },
          { value: "warm_minimalism", label: "Warm minimalism" },
          { value: "scandinavian", label: "Scandinavian" },
          { value: "minimalist", label: "Minimalist" },
          { value: "mid_century", label: "Mid-Century Modern" },
          { value: "wabi_sabi", label: "Wabi-Sabi" },
          { value: "boho", label: "Eclectic / Boho" },
        ],
      },
      { id: "budget", label: "Budget range", type: "select", options: BUDGET_OPTIONS },
      {
        id: "spaceConstraint",
        label: "Space constraints",
        type: "select",
        options: [
          { value: "small_space", label: "Small / compact layout" },
          { value: "standard", label: "Standard layout" },
          { value: "open_plan", label: "Open-plan / loft" },
          { value: "low_light", label: "Limited natural light" },
        ],
      },
      { id: "renterFriendly", label: "Renter-friendly only (no permanent changes)", type: "toggle" },
    ];
    return { controls };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "aesthetics")) {
      clarifications.push({
        id: "aesthetics",
        question: "Which design direction feels closest to your taste?",
        options: [
          { value: "japandi", label: "Japandi (warm minimalism)" },
          { value: "warm_modern", label: "Warm organic modern" },
          { value: "mid_century", label: "Mid-century modern" },
          { value: "scandinavian", label: "Light Scandinavian" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "What budget are you working with?",
        options: [
          { value: "budget", label: "Budget & DIY finds" },
          { value: "moderate", label: "Mid-range mix" },
          { value: "elevated", label: "Investment pieces" },
          { value: "luxury", label: "Designer / bespoke" },
        ],
      });
    }
    if (!hasValue(merged, "spaceConstraint") && clarifications.length < 2) {
      clarifications.push({
        id: "spaceConstraint",
        question: "Any layout or light constraints to design around?",
        options: [
          { value: "small_space", label: "Small space / need storage" },
          { value: "low_light", label: "Low natural light" },
          { value: "open_plan", label: "Open-plan / zoning" },
          { value: "standard", label: "Standard layout" },
        ],
      });
    }
    return clarifications.slice(0, 3);
  },
  buildDiscoveryTasks(_rawIntent, _extracted, merged) {
    const aesthetics = stringArrayValue(merged, "aesthetics");
    const style = (aesthetics[0] ?? "modern").replace(/_/g, " ");
    const room = (stringValue(merged, "room") ?? "apartment").replace(/_/g, " ");
    const isSmall = stringValue(merged, "spaceConstraint") === "small_space";
    const isRenter = merged.renterFriendly === true;
    const keepItems = stringArrayValue(merged, "exclusions").flatMap((constraint) => {
      const item = constraint.match(/^without replacing (?:(?:my|our|the|an?)\s+)?(.+)$/i)?.[1];
      return item ? [item] : [];
    });
    const around = keepItems.length ? ` around an ${keepItems.join(" and ")}` : "";

    const tasks: DiscoveryTask[] = [
      {
        id: `design-transformations-${slugify(style)}`,
        label: `Real ${titleCase(style)} ${room} transformations`,
        objective: `Inspect real before-and-after ${style} ${room} tours and spatial layouts.`,
        queries: [
          { strategy: "caption", text: `${style} apartment` },
          { strategy: "caption", text: `${style} ${room} makeover` },
          { strategy: "visual", text: `${style} ${room} interior with natural wood and neutral textiles${around}` },
        ],
      },
      {
        id: `design-materials-${slugify(style)}`,
        label: keepItems.length ? "Natural materials & existing furniture" : "Natural materials & key furniture pieces",
        objective: `Find ${style} wood tones, textiles, and tactile materials that work in a ${room}${around}.`,
        queries: [
          { strategy: "caption", text: keepItems.length ? `${style} natural materials` : `${style} furniture` },
          { strategy: "visual", text: keepItems.length ? `natural materials, ceramic accents and woven rug in a ${style} ${room}${around}` : `oak wood furniture linen sofa ceramic accents and woven rug in ${style} room` },
        ],
      },
      {
        id: `design-lighting-${slugify(style)}`,
        label: `Lighting & warm atmosphere`,
        objective: `See how layered lamps, paper lanterns, and warm bulbs transform a ${room}.`,
        queries: [
          { strategy: "caption", text: `${style} lighting` },
          { strategy: "visual", text: `cozy ambient floor lamp rice paper pendant warm evening lighting apartment` },
        ],
      },
      {
        id: `design-storage-${slugify(style)}`,
        label: isSmall ? `Small-space storage & layout hacks` : `Storage & clutter-free organization`,
        objective: `Discover functional storage solutions that keep a ${style} ${room} calm and uncluttered.`,
        queries: [
          { strategy: "caption", text: `small apartment storage` },
          { strategy: "visual", text: `minimalist built-in shelving hidden storage compact apartment organization` },
        ],
      },
      {
        id: `design-budget-${slugify(style)}`,
        label: isRenter ? `Renter-friendly & budget alternatives` : `Budget alternatives & IKEA hacks`,
        objective: `Find affordable dupes, DIY upgrades, and practical drawbacks creators learned after living with them.`,
        queries: [
          { strategy: "caption", text: isRenter ? `renter friendly makeover` : `${style} budget decor` },
          { strategy: "caption", text: `apartment makeover budget` },
        ],
      },
    ];

    return tasks;
  },
};

const experienceDomain: DomainDefinition = {
  id: "experience",
  label: "Date Nights, Weekends & Celebrations",
  outcomeType: "experience_plan",
  keywords: [
    "date",
    "romantic",
    "anniversary",
    "birthday",
    "celebration",
    "party",
    "weekend",
    "tonight",
    "evening",
    "dinner",
    "cocktail",
    "speakeasy",
    "surprise",
    "hangout",
    "proposal",
    "gathering",
    "hosting",
    "host",
  ],
  phrases: [
    "date night",
    "things to do this weekend",
    "organize a birthday",
    "plan a birthday",
    "dinner party",
    "anniversary night",
    "fun night out",
    "weekend plans",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const city = extractDestination(rawIntent);
    const occasion = /\bdate\b/.test(normalized)
      ? "date_night"
      : /\banniversary\b/.test(normalized)
        ? "anniversary"
        : /\bbirthday\b/.test(normalized)
          ? "birthday"
          : /\bweekend\b/.test(normalized)
            ? "weekend_outing"
            : /\b(dinner party|host|hosting)\b/.test(normalized)
              ? "hosting"
              : "celebration";

    const vibe = extractMatchedList(normalized, {
      romantic: /\b(romantic|intimate|candlelit|cozy|unforgettable)\b/,
      playful: /\b(fun|playful|games?|activity|interactive|creative|quirky|unusual|unexpected)\b/,
      foodie: /\b(food|dinner|tasting|wine|cocktail|speakeasy|dessert)\b/,
      outdoors: /\b(sunset|picnic|rooftop|walk|outdoors?|stargazing|beach)\b/,
      artsy: /\b(art|jazz|live music|gallery|museum|vinyl|theater)\b/,
      at_home: /\b(at home|stay in|home|indoor|cozy night)\b/,
    });

    const constraints: PreferenceValues = { occasion };
    if (budget) constraints.budget = budget;
    if (city) constraints.city = city;
    if (vibe.includes("at_home")) constraints.setting = "at_home";

    const preferences: PreferenceValues = {};
    if (vibe.length > 0) preferences.vibe = vibe;

    const occasionLabel = titleCase(occasion.replace(/_/g, " "));
    return {
      constraints,
      preferences,
      subject: city ? `${occasionLabel} in ${city}` : occasionLabel,
      keywords: tokenizeMeaningful(rawIntent),
      context: city ? `${occasionLabel} experience in ${city}` : `${occasionLabel} experience`,
    };
  },
  buildPreferenceSchema() {
    const controls: PreferenceControl[] = [
      {
        id: "occasion",
        label: "Occasion",
        type: "select",
        required: true,
        options: [
          { value: "date_night", label: "Date night" },
          { value: "anniversary", label: "Anniversary" },
          { value: "birthday", label: "Birthday celebration" },
          { value: "weekend_outing", label: "Weekend outing" },
          { value: "hosting", label: "Hosting at home" },
        ],
      },
      {
        id: "vibe",
        label: "Energy & vibe",
        type: "multi_select",
        options: [
          { value: "romantic", label: "Intimate & romantic" },
          { value: "playful", label: "Playful & interactive" },
          { value: "foodie", label: "Food & craft cocktails" },
          { value: "artsy", label: "Live music, jazz & culture" },
          { value: "outdoors", label: "Sunset, rooftop or outdoors" },
          { value: "at_home", label: "Elevated night in" },
        ],
      },
      { id: "budget", label: "Budget", type: "select", options: BUDGET_OPTIONS },
      {
        id: "setting",
        label: "Setting",
        type: "select",
        options: [
          { value: "out_in_town", label: "Out in the city" },
          { value: "at_home", label: "At home" },
          { value: "outdoors", label: "Outdoors / scenic" },
        ],
      },
      { id: "city", label: "City or neighborhood (optional)", type: "text", placeholder: "e.g. NYC, London, Dubai" },
    ];
    return { controls };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "vibe")) {
      clarifications.push({
        id: "vibe",
        question: "What kind of atmosphere fits best?",
        options: [
          { value: "romantic", label: "Intimate & candlelit" },
          { value: "playful", label: "Playful activity + drinks" },
          { value: "foodie", label: "Memorable food & hidden bar" },
          { value: "at_home", label: "Elevated night at home" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "What budget do you have in mind?",
        options: BUDGET_OPTIONS,
      });
    }
    if (!hasValue(merged, "setting") && clarifications.length < 2) {
      clarifications.push({
        id: "setting",
        question: "Going out or staying in?",
        options: [
          { value: "out_in_town", label: "Going out" },
          { value: "at_home", label: "Staying in" },
          { value: "outdoors", label: "Outdoors / sunset" },
        ],
      });
    }
    return clarifications.slice(0, 3);
  },
  buildDiscoveryTasks(_rawIntent, _extracted, merged) {
    const occasion = (stringValue(merged, "occasion") ?? "date_night").replace(/_/g, " ");
    const city = stringValue(merged, "city");
    const citySuffix = city ? ` ${city.toLowerCase()}` : "";
    const vibes = stringArrayValue(merged, "vibe");
    const atHome = stringValue(merged, "setting") === "at_home" || vibes.includes("at_home");
    const diningExcluded = stringArrayValue(merged, "exclusions")
      .some((exclusion) => /\b(restaurants?|dinner|dining)\b/i.test(exclusion));

    const tasks: DiscoveryTask[] = [
      {
        id: `exp-concepts-${slugify(occasion)}`,
        label: `Memorable ${occasion} concepts`,
        objective: `Discover creative, non-cliché ${occasion} ideas shared by real people.`,
        queries: [
          { strategy: "caption", text: diningExcluded ? `${occasion} activities${citySuffix}` : `${occasion} ideas${citySuffix}` },
          {
            strategy: "visual",
            text: diningExcluded
              ? `unusual ${occasion} activities like pottery, immersive art or stargazing${citySuffix}`
              : atHome
              ? `candlelit table setup vinyl records homemade dinner cozy apartment evening`
              : `couple enjoying intimate candlelit dinner and rooftop evening view`,
          },
        ],
      },
      {
        id: `exp-activity-${slugify(occasion)}`,
        label: `Interactive activities & shared moments`,
        objective: `Find hands-on experiences like pottery, jazz lounges, cooking together, or sunset picnics.`,
        queries: [
          { strategy: "caption", text: `unique ${occasion}${citySuffix}` },
          { strategy: "visual", text: `creative evening activity pottery class live jazz or sunset picnic${citySuffix}` },
        ],
      },
      ...(diningExcluded ? [] : [{
        id: `exp-food-drinks-${slugify(occasion)}`,
        label: `Dining, cocktails & dessert stops`,
        objective: `Surface standout dining spots, hidden speakeasies, or elevated home menus.`,
        queries: [
          { strategy: "caption", text: atHome ? `date night dinner recipe` : `hidden speakeasy cocktail bar${citySuffix}` },
          { strategy: "visual", text: `craft cocktails plated dinner dessert at intimate moody restaurant` },
        ],
      }] satisfies DiscoveryTask[]),
      {
        id: `exp-details-${slugify(occasion)}`,
        label: `Thoughtful touches & pacing tips`,
        objective: `Gather real creator tips on timing, reservations, and personal touches that make the night feel special.`,
        queries: [
          { strategy: "caption", text: `${occasion} vlog${citySuffix}` },
          { strategy: "caption", text: `best ${occasion}` },
        ],
      },
    ];
    return tasks;
  },
};

const fashionDomain: DomainDefinition = {
  id: "fashion",
  label: "Fashion & Personal Style",
  outcomeType: "mood_board",
  keywords: [
    "fashion",
    "style",
    "wardrobe",
    "outfit",
    "outfits",
    "clothes",
    "clothing",
    "capsule",
    "streetwear",
    "menswear",
    "womenswear",
    "sneakers",
    "tailoring",
    "dress",
    "jacket",
    "shoes",
    "accessories",
    "lookbook",
  ],
  phrases: [
    "fashion style",
    "personal style",
    "capsule wardrobe",
    "what to wear",
    "improve my style",
    "outfit ideas",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const styles = extractMatchedList(normalized, {
      contemporary: /\b(contemporary|modern)\b/,
      minimalist: /\b(minimal|minimalist|capsule|clean|quiet luxury|old money)\b/,
      streetwear: /\b(streetwear|oversized|urban|sneakers|skate)\b/,
      smart_casual: /\b(smart casual|tailored|classic|elevated|chic|workwear)\b/,
      vintage: /\b(vintage|thrift|retro|y2k|archive)\b/,
      avant_garde: /\b(avant|edgy|experimental|monochrome)\b/,
    });
    const occasion = /\b(work|office|corporate)\b/.test(normalized)
      ? "work"
      : /\b(date|evening|night out|wedding|formal)\b/.test(normalized)
        ? "evening"
        : /\b(everyday|daily|casual)\b/.test(normalized)
          ? "everyday"
          : undefined;

    const constraints: PreferenceValues = {};
    if (budget) constraints.budget = budget;
    if (occasion) constraints.occasion = occasion;
    const climatePlace = rawIntent.match(/\b([\p{Lu}][\p{L}'’-]*(?:\s+[\p{Lu}][\p{L}'’-]*){0,2})['’]s\s+(?:climate|weather)\b/u)?.[1]
      ?? (/\b(climate|weather)\b/.test(normalized) ? extractDestination(rawIntent) : undefined);
    if (climatePlace) constraints.city = climatePlace;
    const warm = /\b(hot|warm|humid|tropical|summer)\b/.test(normalized);
    const cool = /\b(cold|cool|winter)\b/.test(normalized);
    if (warm || cool) constraints.season = warm && cool ? "all_season" : warm ? "warm" : "cool";
    const audience = /\b(menswear|men['’]s|for men)\b/.test(normalized) ? "menswear"
      : /\b(womenswear|women['’]s|for women)\b/.test(normalized) ? "womenswear" : undefined;
    if (audience) constraints.targetAudience = audience;

    const preferences: PreferenceValues = {};
    if (styles.length > 0) preferences.style = styles;

    return {
      constraints,
      preferences,
      subject: styles.length > 0 ? `${titleCase(styles[0].replace(/_/g, " "))} wardrobe` : "personal style",
      keywords: tokenizeMeaningful(rawIntent),
      context: climatePlace ? `Wardrobe for ${climatePlace}'s climate` : "personal style & wardrobe curation",
    };
  },
  buildPreferenceSchema() {
    return {
      controls: [
        {
          id: "style",
          label: "Style direction",
          type: "multi_select",
          options: [
            { value: "contemporary", label: "Contemporary" },
            { value: "minimalist", label: "Clean / Quiet Luxury" },
            { value: "smart_casual", label: "Smart Casual & Tailored" },
            { value: "streetwear", label: "Streetwear & Relaxed" },
            { value: "vintage", label: "Vintage & Thrifted" },
            { value: "avant_garde", label: "Expressive / Monochrome" },
          ],
        },
        {
          id: "occasion",
          label: "Primary occasion",
          type: "select",
          options: [
            { value: "everyday", label: "Everyday wardrobe" },
            { value: "work", label: "Work / Creative office" },
            { value: "evening", label: "Evening & events" },
            { value: "travel", label: "Versatile travel capsule" },
          ],
        },
        { id: "budget", label: "Budget level", type: "select", options: BUDGET_OPTIONS },
        {
          id: "season",
          label: "Season",
          type: "select",
          options: [
            { value: "all_season", label: "Year-round layers" },
            { value: "warm", label: "Warm weather" },
            { value: "cool", label: "Cool / Autumn-Winter" },
          ],
        },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "style")) {
      clarifications.push({
        id: "style",
        question: "Which aesthetic direction feels most like you?",
        options: [
          { value: "minimalist", label: "Clean & timeless" },
          { value: "smart_casual", label: "Tailored smart-casual" },
          { value: "streetwear", label: "Relaxed streetwear" },
          { value: "vintage", label: "Vintage & thrifted" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "What price tier are you shopping in?",
        options: BUDGET_OPTIONS,
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(_rawIntent, _extracted, merged) {
    const style = (stringArrayValue(merged, "style")[0] ?? "minimalist").replace(/_/g, " ");
    const audience = stringValue(merged, "targetAudience");
    const city = stringValue(merged, "city")?.toLowerCase();
    const season = stringValue(merged, "season");
    const climate = season === "warm" ? " for hot weather" : season === "cool" ? " for cold weather" : city ? ` for ${city}'s climate` : "";
    const look = [style, audience].filter(Boolean).join(" ");
    return [
      {
        id: `fashion-silhouettes-${slugify(style)}`,
        label: `Core ${titleCase(style)} silhouettes & proportions`,
        objective: `Study real outfit proportions, fits, and styling formulas for ${style} looks.`,
        queries: [
          { strategy: "caption", text: `${look} outfit ideas${city ? ` ${city}` : ""}` },
          { strategy: "visual", text: `full body street style ${look} outfit proportions${climate}` },
        ],
      },
      {
        id: `fashion-essentials-${slugify(style)}`,
        label: city ? `Wardrobe essentials for ${merged.city}'s climate` : "Capsule wardrobe essentials",
        objective: `Identify versatile staple pieces creators wear repeatedly.`,
        queries: [
          { strategy: "caption", text: audience ? `${audience} wardrobe essentials` : "capsule wardrobe essentials" },
          { strategy: "visual", text: `versatile ${look} capsule wardrobe fabrics and staples${climate}` },
        ],
      },
      {
        id: `fashion-quality-${slugify(style)}`,
        label: `Fabric quality & honest brand reviews`,
        objective: `Compare real creator wear-tests, fabric quality, and value alternatives.`,
        queries: [
          { strategy: "caption", text: `wardrobe staples worth it` },
          { strategy: "caption", text: `how to improve your style` },
        ],
      },
    ];
  },
};

const COOKING_DISHES = /\b(ramen|sushi|pasta|sourdough|dumplings?|tacos?|curr(?:y|ies)|risotto|biryani|pho|kimchi|paella|gnocchi)\b/i;

const foodCookingDomain: DomainDefinition = {
  id: "food_cooking",
  label: "Cooking & Culinary Skills",
  outcomeType: "learning_journey",
  keywords: [
    "cook",
    "cooking",
    "recipe",
    "recipes",
    "italian",
    "pasta",
    "sourdough",
    "baking",
    "bake",
    "chef",
    "cuisine",
    "kitchen",
    "meal",
    "dish",
    "ramen",
    "sushi",
    "french",
    "mexican",
    "thai",
    "espresso",
    "coffee",
    "fermentation",
  ],
  phrases: [
    "learn italian cooking",
    "learn to cook",
    "cooking skills",
    "make pasta",
    "how to cook",
    "meal prep",
  ],
  extract(rawIntent, normalized) {
    const cuisines = [
      "italian",
      "japanese",
      "french",
      "mexican",
      "thai",
      "indian",
      "korean",
      "mediterranean",
      "chinese",
      "spanish",
      "middle eastern",
      "vietnamese",
    ];
    const cuisine = cuisines.find((c) => new RegExp(`\\b${c}\\b`).test(normalized));
    const dish = normalized.match(COOKING_DISHES)?.[0];
    const atHome = /\b(at home|homemade|home cooking)\b/.test(normalized);
    const authentic = /\b(authentic|traditional)\b/.test(normalized);
    const skillLevel = /\b(beginner|never cooked|basics|scratch|start)\b/.test(normalized)
      ? "beginner"
      : /\b(intermediate|improve|level up)\b/.test(normalized)
        ? "intermediate"
        : /\b(advanced|chef|master|pro)\b/.test(normalized)
          ? "advanced"
          : undefined;
    const dietary = extractMatchedList(normalized, {
      vegetarian: /\bvegetarian\b/,
      vegan: /\bvegan\b/,
      gluten_free: /\bgluten[- ]free\b/,
      high_protein: /\b(high[- ]protein|protein)\b/,
    });

    const constraints: PreferenceValues = {};
    if (cuisine) constraints.cuisine = titleCase(cuisine);
    if (skillLevel) constraints.skillLevel = skillLevel;
    if (dietary.length > 0) constraints.dietary = dietary;
    if (dish) constraints.dish = dish;
    if (atHome) constraints.setting = "at_home";
    const time = normalized.match(/\b(\d+)\s*(?:minutes?|mins?)\b/)?.[1];
    if (time) constraints.availableTime = Number(time) <= 30 ? "30m" : Number(time) <= 60 ? "60m" : "weekend";
    const focus = [cuisine ? titleCase(cuisine) : undefined, dish].filter(Boolean).join(" ");
    const preferences: PreferenceValues = authentic ? { authenticity: "authentic" } : {};

    return {
      constraints,
      preferences,
      subject: focus || "cooking",
      keywords: tokenizeMeaningful(rawIntent),
      context: dish ? `Learn to make ${focus}${atHome ? " at home" : ""}` : `${cuisine ? `${titleCase(cuisine)} ` : ""}culinary learning journey`,
    };
  },
  buildPreferenceSchema() {
    return {
      controls: [
        { id: "cuisine", label: "Cuisine or focus", type: "text", placeholder: "e.g. Italian, Japanese, Sourdough" },
        {
          id: "skillLevel",
          label: "Current experience",
          type: "select",
          options: [
            { value: "beginner", label: "Beginner" },
            { value: "intermediate", label: "Home cook (Intermediate)" },
            { value: "advanced", label: "Confident / Advanced" },
          ],
        },
        {
          id: "dietary",
          label: "Dietary preferences",
          type: "multi_select",
          options: [
            { value: "none", label: "No restrictions" },
            { value: "vegetarian", label: "Vegetarian" },
            { value: "vegan", label: "Vegan" },
            { value: "gluten_free", label: "Gluten-free" },
            { value: "high_protein", label: "High-protein" },
          ],
        },
        {
          id: "availableTime",
          label: "Time per cooking session",
          type: "select",
          options: [
            { value: "30m", label: "Under 30 minutes" },
            { value: "60m", label: "30–60 minutes" },
            { value: "weekend", label: "Slow weekend projects" },
          ],
        },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "skillLevel")) {
      clarifications.push({
        id: "skillLevel",
        question: "What is your current comfort level in the kitchen?",
        options: [
          { value: "beginner", label: "Starting from scratch" },
          { value: "intermediate", label: "Comfortable home cook" },
          { value: "advanced", label: "Ready for restaurant techniques" },
        ],
      });
    }
    if (!hasValue(merged, "availableTime")) {
      clarifications.push({
        id: "availableTime",
        question: "How much time do you usually have to cook?",
        options: [
          { value: "30m", label: "Quick weeknight (under 30m)" },
          { value: "60m", label: "Standard (30–60m)" },
          { value: "weekend", label: "Slow weekend projects" },
        ],
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(_rawIntent, extracted, merged) {
    const dish = stringValue(merged, "dish");
    const cuisine = ([stringValue(merged, "cuisine"), dish].filter(Boolean).join(" ") || extracted.subject).toLowerCase();
    const home = merged.setting === "at_home" ? " at home" : "";
    const authentic = merged.authenticity === "authentic" ? "authentic " : "";
    return [
      {
        id: `cooking-foundations-${slugify(cuisine)}`,
        label: `Foundational ${titleCase(cuisine)} techniques`,
        objective: `Learn core knife work, heat control, sauces, and pantry staples from real chefs.`,
        queries: [
          { strategy: "caption", text: `${cuisine} basics` },
          { strategy: "visual", text: `creator demonstrating techniques and ingredients for ${authentic}${cuisine}${home}` },
        ],
      },
      {
        id: `cooking-signature-${slugify(cuisine)}`,
        label: dish ? `${titleCase(cuisine)} step by step` : "Signature dishes to master first",
        objective: `Find step-by-step approachable dishes that build confidence quickly.`,
        queries: [
          { strategy: "caption", text: `${authentic || "easy "}${cuisine} recipe` },
          { strategy: "visual", text: `step by step recipe for ${authentic}${cuisine}${home}` },
        ],
      },
      {
        id: `cooking-mistakes-${slugify(cuisine)}`,
        label: `Common mistakes & pro upgrades`,
        objective: `Spot what separates great results from common beginner pitfalls.`,
        queries: [
          { strategy: "caption", text: `${cuisine} mistakes` },
          { strategy: "caption", text: `authentic ${cuisine} tips` },
        ],
      },
    ];
  },
};

const learningHobbyDomain: DomainDefinition = {
  id: "learning_hobby",
  label: "Hobbies & Skill Building",
  outcomeType: "learning_journey",
  keywords: [
    "hobby",
    "hobbies",
    "learn",
    "skill",
    "photography",
    "pottery",
    "ceramics",
    "guitar",
    "piano",
    "music",
    "running",
    "fitness",
    "climbing",
    "chess",
    "drawing",
    "painting",
    "woodworking",
    "gardening",
    "language",
    "coding",
    "surfing",
  ],
  phrases: [
    "new hobby",
    "find a hobby",
    "learn how to",
    "get into",
    "start learning",
    "pick up a",
    "film photography",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const skillLevel = /\b(beginner|new|start|first time|scratch)\b/.test(normalized)
      ? "beginner"
      : /\bintermediate\b/.test(normalized)
        ? "intermediate"
        : undefined;
    const keywords = tokenizeMeaningful(rawIntent);
    const hobbyStopWords = new Set([
      "hobby",
      "hobbies",
      "new",
      "learn",
      "learning",
      "start",
      "starting",
      "pick",
      "picking",
      "try",
      "trying",
      "beginner",
      "beginners",
      "skill",
      "skills",
      "practice",
      "practicing",
      "improve",
      "master",
      "getting",
    ]);
    const topic = keywords.find((k) => !hobbyStopWords.has(k));

    const constraints: PreferenceValues = {};
    if (budget) constraints.budget = budget;
    if (skillLevel) constraints.skillLevel = skillLevel;
    if (topic) constraints.topic = titleCase(topic);

    return {
      constraints,
      preferences: {},
      subject: topic ? titleCase(topic) : "a new hobby",
      keywords,
      context: topic ? `learning ${topic}` : "exploring a new hobby",
    };
  },
  buildPreferenceSchema() {
    return {
      controls: [
        { id: "topic", label: "Topic or interest area", type: "text", placeholder: "e.g. Film photography, Pottery, Guitar" },
        {
          id: "skillLevel",
          label: "Starting level",
          type: "select",
          options: [
            { value: "beginner", label: "Complete beginner" },
            { value: "intermediate", label: "Some experience" },
            { value: "returning", label: "Returning after a break" },
          ],
        },
        {
          id: "weeklyTime",
          label: "Weekly time commitment",
          type: "select",
          options: [
            { value: "2h", label: "1–2 hours / week" },
            { value: "5h", label: "3–5 hours / week" },
            { value: "10h", label: "Deep dive (5+ hours / week)" },
          ],
        },
        { id: "budget", label: "Starter gear budget", type: "select", options: BUDGET_OPTIONS },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "weeklyTime")) {
      clarifications.push({
        id: "weeklyTime",
        question: "How much time can you spend each week?",
        options: [
          { value: "2h", label: "1–2 hours a week" },
          { value: "5h", label: "3–5 hours a week" },
          { value: "10h", label: "5+ hours a week" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "What starter budget feels comfortable?",
        options: BUDGET_OPTIONS,
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(_rawIntent, extracted, merged) {
    const topic = (stringValue(merged, "topic") ?? extracted.subject).toLowerCase();
    const isOpenHobby = topic === "a new hobby";
    return [
      {
        id: `hobby-explore-${slugify(topic)}`,
        label: isOpenHobby ? `Inspiring creative & active hobbies` : `Getting started with ${titleCase(topic)}`,
        objective: isOpenHobby
          ? `Explore genuine creator stories about hobbies that stuck and why they love them.`
          : `See how real beginners start ${topic} without wasting money or getting stuck.`,
        queries: [
          { strategy: "caption", text: isOpenHobby ? `hobbies to try` : `${topic} for beginners` },
          { strategy: "visual", text: isOpenHobby ? `person practicing creative craft photography pottery outdoor hobby` : `beginner practicing ${topic} hands-on workspace tutorial` },
        ],
      },
      {
        id: `hobby-gear-${slugify(topic)}`,
        label: `Essential starter setup & budget picks`,
        objective: `Find what gear is actually necessary versus overhyped.`,
        queries: [
          { strategy: "caption", text: isOpenHobby ? `cheap hobbies` : `${topic} starter kit` },
          { strategy: "caption", text: isOpenHobby ? `creative hobbies` : `${topic} mistakes` },
        ],
      },
      {
        id: `hobby-progress-${slugify(topic)}`,
        label: `30-day progress & realistic expectations`,
        objective: `Watch real progression logs and honest creator reflections.`,
        queries: [
          { strategy: "caption", text: isOpenHobby ? `new hobby journey` : `${topic} progress` },
          { strategy: "visual", text: `before and after skill progression project showcase ${topic}` },
        ],
      },
    ];
  },
};

const productComparisonDomain: DomainDefinition = {
  id: "product_comparison",
  label: "Product Research & Comparison",
  outcomeType: "comparison_board",
  keywords: [
    "compare",
    "comparison",
    "buy",
    "buying",
    "versus",
    "vs",
    "review",
    "reviews",
    "worth",
    "headphones",
    "camera",
    "laptop",
    "espresso",
    "machine",
    "chair",
    "mattress",
    "stroller",
    "monitor",
    "phone",
    "backpack",
    "skincare",
    "product",
    "products",
  ],
  phrases: [
    "compare products",
    "before buying",
    "which should i buy",
    "worth it",
    "best ",
    " vs ",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const keywords = tokenizeMeaningful(rawIntent).filter(
      (k) => !["compare", "comparison", "buy", "buying", "product", "products", "before", "worth", "review", "reviews"].includes(k),
    );
    const category = keywords.slice(0, 3).join(" ");

    const constraints: PreferenceValues = {};
    if (category) constraints.category = titleCase(category);
    if (budget) constraints.budget = budget;

    return {
      constraints,
      preferences: {},
      subject: category ? titleCase(category) : "product options",
      keywords,
      context: category ? `comparing ${category} before buying` : "product comparison",
    };
  },
  buildPreferenceSchema() {
    return {
      controls: [
        { id: "category", label: "Product category", type: "text", placeholder: "e.g. Espresso machines, Noise-canceling headphones", required: true },
        { id: "budget", label: "Target budget", type: "select", options: BUDGET_OPTIONS },
        {
          id: "priorities",
          label: "What matters most",
          type: "multi_select",
          options: [
            { value: "durability", label: "Longevity & build quality" },
            { value: "value", label: "Best value for money" },
            { value: "design", label: "Design & ergonomics" },
            { value: "performance", label: "Top performance" },
            { value: "simplicity", label: "Ease of use" },
          ],
        },
        { id: "useCase", label: "Primary use case", type: "text", placeholder: "e.g. Daily commute, small kitchen counter" },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "priorities")) {
      clarifications.push({
        id: "priorities",
        question: "What matters most in your decision?",
        options: [
          { value: "value", label: "Best value for money" },
          { value: "durability", label: "Built to last" },
          { value: "performance", label: "Peak performance" },
          { value: "design", label: "Design & compact footprint" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "What price tier are you considering?",
        options: BUDGET_OPTIONS,
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(_rawIntent, extracted, merged) {
    const category = (stringValue(merged, "category") ?? extracted.subject).toLowerCase();
    return [
      {
        id: `compare-head2head-${slugify(category)}`,
        label: `Head-to-head ${titleCase(category)} comparisons`,
        objective: `Compare top contenders side-by-side in real hands-on tests.`,
        queries: [
          { strategy: "caption", text: `${category} comparison` },
          { strategy: "visual", text: `side by side hands-on product test ${category} on desk` },
        ],
      },
      {
        id: `compare-longterm-${slugify(category)}`,
        label: `Long-term owner reviews & regrets`,
        objective: `Find owners reviewing ${category} after months of real use, not just unboxings.`,
        queries: [
          { strategy: "caption", text: `${category} honest review` },
          { strategy: "caption", text: `${category} regrets` },
        ],
      },
      {
        id: `compare-value-${slugify(category)}`,
        label: `Best-value alternatives`,
        objective: `Identify underrated alternatives that deliver most of the experience for less.`,
        queries: [
          { strategy: "caption", text: `best budget ${category}` },
          { strategy: "visual", text: `closeup comparison build quality details ${category}` },
        ],
      },
    ];
  },
};

const businessOpportunityDomain: DomainDefinition = {
  id: "business_opportunity",
  label: "Business & Market Discovery",
  outcomeType: "opportunity_board",
  keywords: [
    "business",
    "startup",
    "opportunity",
    "opportunities",
    "niche",
    "market",
    "saas",
    "ecommerce",
    "side",
    "hustle",
    "founder",
    "customers",
    "pain",
    "problems",
    "monetize",
    "brand",
    "venture",
    "agency",
  ],
  phrases: [
    "business opportunities",
    "startup ideas",
    "consumer problems",
    "side business",
    "market gap",
    "unmet needs",
  ],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const keywords = tokenizeMeaningful(rawIntent).filter(
      (k) => !["business", "opportunity", "opportunities", "discover", "startup", "ideas"].includes(k),
    );
    const industry = keywords.slice(0, 2).join(" ");

    const constraints: PreferenceValues = {};
    if (industry) constraints.industry = titleCase(industry);
    if (budget) constraints.budget = budget;

    return {
      constraints,
      preferences: {},
      subject: industry ? `${titleCase(industry)} market` : "business opportunities",
      keywords,
      context: industry ? `market opportunities in ${industry}` : "consumer problem & opportunity discovery",
    };
  },
  buildPreferenceSchema() {
    return {
      controls: [
        { id: "industry", label: "Industry or niche", type: "text", placeholder: "e.g. Pet care, Creator tools, Local services" },
        { id: "targetAudience", label: "Target audience", type: "text", placeholder: "e.g. Solo founders, busy parents, renters" },
        {
          id: "focus",
          label: "Opportunity lens",
          type: "multi_select",
          options: [
            { value: "pain_points", label: "Observed consumer complaints" },
            { value: "underserved", label: "Underserved niches" },
            { value: "bootstrapped", label: "Low-capital / bootstrapped" },
            { value: "local", label: "Local / service businesses" },
          ],
        },
        { id: "budget", label: "Starting capital", type: "select", options: BUDGET_OPTIONS },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "focus")) {
      clarifications.push({
        id: "focus",
        question: "What type of opportunity are you exploring?",
        options: [
          { value: "pain_points", label: "Real consumer frustrations" },
          { value: "bootstrapped", label: "Low-capital digital / niche product" },
          { value: "local", label: "Local or physical service" },
          { value: "underserved", label: "Fast-growing underserved niche" },
        ],
      });
    }
    if (!hasValue(merged, "budget")) {
      clarifications.push({
        id: "budget",
        question: "How much starting capital are you comfortable with?",
        options: BUDGET_OPTIONS,
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(_rawIntent, extracted, merged) {
    const industry = (stringValue(merged, "industry") ?? "").toLowerCase();
    const prefix = industry ? `${industry} ` : "";
    return [
      {
        id: `biz-pain-${slugify(industry || "market")}`,
        label: `Observed customer pain points`,
        objective: `Surface genuine complaints, workarounds, and unmet needs people voice on social video.`,
        queries: [
          { strategy: "caption", text: `${prefix}annoying problem` },
          { strategy: "caption", text: `${prefix}wish existed` },
        ],
      },
      {
        id: `biz-case-studies-${slugify(industry || "market")}`,
        label: `Real founder & operator breakdowns`,
        objective: `Inspect real small-business economics, traction stories, and margins.`,
        queries: [
          { strategy: "caption", text: `${prefix}small business` },
          { strategy: "visual", text: `founder packing orders or walking through small business operations` },
        ],
      },
      {
        id: `biz-drawbacks-${slugify(industry || "market")}`,
        label: `Hidden operational bottlenecks`,
        objective: `Learn what actually breaks when operators scale in ${extracted.subject}.`,
        queries: [
          { strategy: "caption", text: `${prefix}business mistakes` },
          { strategy: "caption", text: `honest small business` },
        ],
      },
    ];
  },
};

export const FALLBACK_DOMAIN: DomainDefinition = {
  id: "action_plan",
  label: "Action Plan",
  outcomeType: "action_plan",
  keywords: [],
  phrases: [],
  extract(rawIntent, normalized) {
    const budget = extractBudget(normalized);
    const keywords = tokenizeMeaningful(rawIntent);
    const subject = keywords.slice(0, 4).join(" ") || rawIntent.trim().slice(0, 40);

    const constraints: PreferenceValues = {};
    if (budget) constraints.budget = budget;
    if (subject) constraints.focus = subject;

    return {
      constraints,
      preferences: {},
      subject,
      keywords,
      context: `actionable plan for ${subject}`,
    };
  },
  buildPreferenceSchema(extracted) {
    return {
      controls: [
        { id: "focus", label: "Specific focus", type: "text", placeholder: `e.g. ${extracted.subject}` },
        {
          id: "timeframe",
          label: "Target timeframe",
          type: "select",
          options: [
            { value: "this_week", label: "This week" },
            { value: "this_month", label: "This month" },
            { value: "quarter", label: "Next 3 months" },
            { value: "flexible", label: "Flexible" },
          ],
        },
        { id: "budget", label: "Budget", type: "select", options: BUDGET_OPTIONS },
        {
          id: "approach",
          label: "Preferred angle",
          type: "multi_select",
          options: [
            { value: "practical", label: "Step-by-step & practical" },
            { value: "creative", label: "Creative & unconventional" },
            { value: "real_stories", label: "Real people's experiences" },
            { value: "pitfalls", label: "Mistakes to avoid" },
          ],
        },
      ],
    };
  },
  buildClarifications(_extracted, merged) {
    const clarifications: Clarification[] = [];
    if (!hasValue(merged, "timeframe")) {
      clarifications.push({
        id: "timeframe",
        question: "What timeframe are you aiming for?",
        options: [
          { value: "this_week", label: "This week" },
          { value: "this_month", label: "This month" },
          { value: "quarter", label: "Next few months" },
          { value: "flexible", label: "No fixed deadline" },
        ],
      });
    }
    if (!hasValue(merged, "approach")) {
      clarifications.push({
        id: "approach",
        question: "What kind of creator perspectives would help most?",
        options: [
          { value: "practical", label: "Practical step-by-step guides" },
          { value: "real_stories", label: "Real firsthand experiences" },
          { value: "creative", label: "Fresh creative angles" },
          { value: "pitfalls", label: "Honest drawbacks & tips" },
        ],
      });
    }
    return clarifications.slice(0, 2);
  },
  buildDiscoveryTasks(rawIntent, extracted, merged) {
    const focus = (stringValue(merged, "focus") ?? extracted.subject ?? rawIntent).toLowerCase().trim();
    const shortPhrase = focus.split(/\s+/).slice(0, 3).join(" ");
    return [
      {
        id: `plan-guides-${slugify(shortPhrase || "goal")}`,
        label: `Real walkthroughs for ${shortPhrase || "your goal"}`,
        objective: `See how real people actually approach ${focus}.`,
        queries: [
          { strategy: "caption", text: shortPhrase || rawIntent.slice(0, 30) },
          { strategy: "visual", text: `person demonstrating practical steps for ${focus}` },
        ],
      },
      {
        id: `plan-experiences-${slugify(shortPhrase || "goal")}`,
        label: `Firsthand experiences & results`,
        objective: `Compare genuine outcomes and lessons learned from people who did ${focus}.`,
        queries: [
          { strategy: "caption", text: `${shortPhrase} tips`.trim() },
          { strategy: "visual", text: `real world results and workspace showcase for ${focus}` },
        ],
      },
      {
        id: `plan-pitfalls-${slugify(shortPhrase || "goal")}`,
        label: `Common pitfalls & alternatives`,
        objective: `Identify honest drawbacks, trade-offs, and smarter alternatives for ${focus}.`,
        queries: [
          { strategy: "caption", text: `${shortPhrase} mistakes`.trim() },
          { strategy: "caption", text: `${shortPhrase} honest review`.trim() },
        ],
      },
    ];
  },
};

export const BUILTIN_DOMAINS: DomainDefinition[] = [
  travelDomain,
  interiorDesignDomain,
  experienceDomain,
  fashionDomain,
  foodCookingDomain,
  learningHobbyDomain,
  productComparisonDomain,
  businessOpportunityDomain,
];

export function scoreDomainMatch(domain: DomainDefinition, normalized: string, tokens: Set<string>): number {
  let score = 0;
  for (const phrase of domain.phrases) {
    if (normalized.includes(phrase)) {
      score += 3;
    }
  }
  for (const keyword of domain.keywords) {
    if (tokens.has(keyword)) {
      score += 1.5;
    }
  }
  return score;
}

export function classifyDomain(rawIntent: string): { domain: DomainDefinition; score: number } {
  const normalized = rawIntent.toLowerCase().replace(/(?<=[a-z])-(?=[a-z])/g, " ");
  const tokens = new Set(tokenizeMeaningful(normalized));
  const explicitProductSearch = /\b(?:which|best)\b[^,.!?;]*\b(?:to|i) buy\b/.test(normalized)
    || /^(?:(?:i want to|i'd like to|help me(?: to)?|can you|please)\s+)*compare\b/.test(normalized);
  if (explicitProductSearch) {
    return { domain: productComparisonDomain, score: Math.max(4.5, scoreDomainMatch(productComparisonDomain, normalized, tokens)) };
  }
  let best: DomainDefinition = FALLBACK_DOMAIN;
  let bestScore = 0;

  for (const domain of BUILTIN_DOMAINS) {
    const cookingDish = domain === foodCookingDomain && COOKING_DISHES.test(normalized)
      && /\b(make|prepare|cook|cooking|bake|baking|recipe)\b/.test(normalized);
    const score = scoreDomainMatch(domain, normalized, tokens) + (cookingDish ? 4.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = domain;
    }
  }

  if (bestScore < 1.5) {
    return { domain: FALLBACK_DOMAIN, score: 0 };
  }

  return { domain: best, score: bestScore };
}

export function normalizeAnswerValue(value: PreferenceValue): PreferenceValue {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed) && trimmed.length <= 3) {
      return Number.parseInt(trimmed, 10);
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }
  return value;
}
