import type { DiscoveryPlanner } from "../contracts";

export const planDiscovery: DiscoveryPlanner = ({ intent, preferences, reactions = [] }) => {
  const hints = Object.values(preferences).flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim().slice(0, 60)).slice(0, 3);
  const feedback = reactions.slice(-6).filter(({ type }) => ["refine", "more_like_this", "alternatives"].includes(type))
    .flatMap(({ note }) => note?.trim() ? [note.trim().slice(0, 80)] : []);
  const context = [...hints, ...feedback.slice(-1)].join(", ");
  const tasks = intent.discoveryTasks.length ? intent.discoveryTasks : [{
    id: "goal", label: "Your intention", objective: intent.goal,
    queries: [{ strategy: "caption" as const, text: intent.goal }],
  }];
  return {
    tasks: tasks.slice(0, 6).map((task) => {
      const seen = new Set<string>();
      const queries = task.queries.map(({ strategy, text }) => ({ strategy, text: text.trim().slice(0, 240) }))
        .filter(({ strategy, text }) => {
          const key = strategy + ":" + text.toLowerCase();
          if (!text || seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 5);
      if (!queries.some(({ strategy }) => strategy === "caption")) queries.unshift({ strategy: "caption", text: task.objective.slice(0, 240) });
      if (!queries.some(({ strategy }) => strategy === "visual")) queries.push({ strategy: "visual", text: task.objective.slice(0, 240) });
      return {
        ...task,
        queries: queries.map((query) => query.strategy === "visual" && context
          ? { ...query, text: `${query.text}; preferences: ${context}`.slice(0, 300) }
          : query),
      };
    }),
  };
};
