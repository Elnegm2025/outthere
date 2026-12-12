import type { DiscoverRequest, DiscoveryPlanner } from "../contracts";
import { BUILTIN_DOMAINS } from "../intent/domains";
import { isInstructionalQuery, normalized, terms, type EvidenceTask } from "./relevance";

function naturalMaterialsScope({ intent, preferences }: Pick<DiscoverRequest, "intent" | "preferences">) {
  const room = preferences.room ?? intent.constraints.room;
  return intent.domain === "interior_design" && typeof room === "string" &&
    /\bnatural materials\b/.test(normalized(intent.rawIntent)) ? room.replace(/_/g, " ") : undefined;
}

export function discoveryScope({ intent, preferences }: Pick<DiscoverRequest, "intent" | "preferences">) {
  const values = { ...intent.constraints, ...intent.preferences, ...preferences };
  const place = intent.domain === "travel" ? values.destination : intent.domain === "experience" ? values.city : null;
  const raw = intent.rawIntent;
  const dish = (intent.domain === "food_cooking" || intent.domain === "learning_hobby")
    ? raw.match(/\b(?:make|cook|prepare|bake)\s+(.+?)(?=\s+(?:at home|from scratch|for|with|on a budget)\b|[.!?,]|$)/i)?.[1]
      .replace(/^(?:(?:an?|the|authentic|real|homemade|traditional)\s+)+/i, "")
    : undefined;
  const climate = intent.domain === "fashion"
    ? (typeof values.city === "string" ? values.city : raw.match(/\b([\p{L}]+)['’]s climate\b/iu)?.[1]) : undefined;
  const excluded = Array.isArray(values.exclusions) && values.exclusions.some((item) => /\b(restaurants?|dining)\b/i.test(item));
  const avoidDining = intent.domain === "experience" && (excluded ||
    /\b(?:no|not|aren['’]t|without|excluding|other than|that are not)\s+(?:any\s+)?restaurants?\b/i.test(raw));
  const materialsRoom = naturalMaterialsScope({ intent, preferences });
  const scope = [
    typeof place === "string" ? place : undefined,
    typeof values.dish === "string" ? values.dish : dish,
    climate,
    ...(materialsRoom ? [materialsRoom, "natural materials"] : []),
  ].filter((value): value is string => Boolean(value?.trim()));
  return { required: scope, avoidDining };
}

export function visualSearchContext({ preferences, reactions = [] }: Pick<DiscoverRequest, "preferences" | "reactions">) {
  const hints = Object.values(preferences).flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim().slice(0, 60)).slice(0, 3);
  const feedback = reactions.slice(-6).filter(({ type }) => ["refine", "more_like_this", "alternatives"].includes(type))
    .flatMap(({ note }) => note?.trim() ? [note.trim().slice(0, 80)] : []);
  return [...hints, ...feedback.slice(-1)].join(", ");
}

export const planDiscovery = (({ intent, preferences }) => {
  const { required, avoidDining } = discoveryScope({ intent, preferences });
  const room = naturalMaterialsScope({ intent, preferences });
  const materials = room ? `${room} natural materials` : undefined;
  const originalValues = { ...intent.constraints, ...intent.preferences };
  const values = { ...originalValues, ...preferences };
  const instructionalTopic = intent.domain === "food_cooking" ? values.dish
    : intent.domain === "learning_hobby" ? values.topic : undefined;
  const placeKey = intent.domain === "travel" ? "destination" : intent.domain === "experience" ? "city" : undefined;
  const changedPlace = placeKey && typeof preferences[placeKey] === "string" && preferences[placeKey].trim() &&
    preferences[placeKey] !== originalValues[placeKey];
  const domain = changedPlace ? BUILTIN_DOMAINS.find(({ id }) => id === intent.domain) : undefined;
  const followUps = intent.discoveryTasks.filter(({ id }) => id.startsWith("followup-")).reverse();
  const categories = domain
    ? domain.buildDiscoveryTasks(intent.rawIntent, domain.extract(intent.rawIntent, intent.rawIntent.toLowerCase()), values)
    : intent.discoveryTasks.filter(({ id }) => !id.startsWith("followup-"));
  const generalTasks = categories.length || (followUps.length && !materials) ? categories : [{
    id: "goal", label: "Your intention", objective: intent.goal,
    queries: [{ strategy: "caption" as const, text: intent.goal }],
  }];
  const roomTasks = materials ? generalTasks.slice(0, 1) : [];
  const tasks = [...roomTasks, ...followUps, ...generalTasks.slice(roomTasks.length)];
  return {
    tasks: tasks.filter(({ id }) => !avoidDining || !id.startsWith("exp-food-drinks-")).slice(0, 6).map((task, index): EvidenceTask => {
      const seen = new Set<string>();
      const contextual = index === 0 && materials ? [{ strategy: "caption" as const, text: materials }, ...task.queries] : task.queries;
      const queries = contextual.map(({ strategy, text }) => ({ strategy, text: text.trim().slice(0, 240) }))
        .filter(({ strategy, text }) => {
          const key = strategy + ":" + text.toLowerCase();
          if (!text || seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 5);
      if (!queries.some(({ strategy }) => strategy === "caption")) queries.unshift({ strategy: "caption", text: task.objective.slice(0, 240) });
      if (!queries.some(({ strategy }) => strategy === "visual")) queries.push({ strategy: "visual", text: task.objective.slice(0, 240) });
      const instructional = typeof instructionalTopic === "string" &&
        queries.some(({ text }) => isInstructionalQuery(text));
      return { ...task, ...(instructional ? { instructionalTopic } : {}), queries: queries.map(({ strategy, text }) => {
        const words = new Set(terms(text));
        const missing = required.filter((topic) => !terms(topic).every((word) => words.has(word)));
        return { strategy, text: [text, ...missing].join(" ").slice(0, 240) };
      }) };
    }),
  };
}) satisfies DiscoveryPlanner;
