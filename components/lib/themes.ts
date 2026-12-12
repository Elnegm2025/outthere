import type { OutcomeType } from "@/lib/contracts";

const themes = {
  travel: { label: "Travel", collection: "Places to go" },
  interior: { label: "Interiors", collection: "Ideas for your space" },
  lifestyle: { label: "Lifestyle", collection: "Ideas to try" },
  cooking: { label: "Food & cooking", collection: "Ideas to cook" },
  fashion: { label: "Personal style", collection: "Looks to keep" },
  learning: { label: "Learning", collection: "Skills to explore" },
  business: { label: "Business", collection: "Opportunities to explore" },
  default: { label: "Open exploration", collection: "Ideas worth keeping" },
};

export type ThemeKey = keyof typeof themes;

export function themeFor(domain: string): ThemeKey {
  const value = domain.toLowerCase().replace(/[_-]/g, " ");
  if (/\b(travel|trip|vacation|tourism)\b/.test(value)) return "travel";
  if (/\b(interior|interiors|decor|renovation)\b/.test(value)) return "interior";
  if (/\b(fashion|style|wardrobe)\b/.test(value)) return "fashion";
  if (/\b(lifestyle|wellness|dating|experience|experiences|event|events)\b/.test(value)) return "lifestyle";
  if (/\b(cooking|food|culinary|recipe|recipes)\b/.test(value)) return "cooking";
  if (/\b(learning|hobby|skills)\b/.test(value)) return "learning";
  if (/\b(business|career|startup|entrepreneurship)\b/.test(value)) return "business";
  return "default";
}

export function labelsFor(domain: string) {
  return themes[themeFor(domain)];
}

export const outcomeLabels: Record<OutcomeType, string> = {
  itinerary: "Itinerary", mood_board: "Mood board", experience_plan: "Experience plan",
  learning_journey: "Learning journey", comparison_board: "Comparison board",
  opportunity_board: "Opportunity board", action_plan: "Action plan",
};
