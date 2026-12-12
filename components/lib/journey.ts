import type { Clarification, DiscoveryResult, Intent, Outcome, PreferenceSchema, PreferenceValue, PreferenceValues, Project, RankedContent, SocialContent } from "@/lib/contracts";
import { hasPreferenceValue } from "../../lib/intent/values";
import { rankContent } from "../../lib/ranking/ranker";

export const emptyDiscovery: DiscoveryResult = { content: [], analyses: [], clusters: [] };

export function orderContent(content: SocialContent[], ranking: RankedContent[]) {
  const positions = new Map(ranking.map(({ contentId }, index) => [contentId, index]));
  return [...content].sort((left, right) => (positions.get(left.id) ?? Infinity) - (positions.get(right.id) ?? Infinity));
}

function retainById<T>(previous: T[], incoming: T[], id: (item: T) => string) {
  const fresh = new Set(incoming.map(id));
  return [...incoming, ...previous.filter((item) => !fresh.has(id(item)))];
}

export function retainDiscovery(previous: DiscoveryResult, incoming: DiscoveryResult): DiscoveryResult {
  return {
    content: retainById(previous.content, incoming.content, (item) => item.id),
    analyses: retainById(previous.analyses, incoming.analyses, (item) => item.contentId),
    clusters: retainById(previous.clusters, incoming.clusters, (item) => item.id),
  };
}

export function applyPreferenceDefaults(
  schema: PreferenceSchema, intent: Pick<Intent, "constraints" | "preferences">, overrides: PreferenceValues,
) {
  return Object.fromEntries(schema.controls.flatMap(({ id }) => {
    const value = overrides[id] ?? intent.preferences[id] ?? intent.constraints[id];
    return value === undefined ? [] : [[id, value]];
  }));
}

export function dedupePreferenceControls(schema: PreferenceSchema, clarifications: Clarification[]) {
  const requiredIds = new Set(schema.controls.filter(({ required }) => required).map(({ id }) => id));
  const seen = new Set<string>();
  const questions = clarifications.filter(({ id }) => {
    if (requiredIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const controls = schema.controls.filter(({ id, required }) => {
    if (seen.has(id) || (!required && requiredIds.has(id))) return false;
    seen.add(id);
    return true;
  });
  return { clarifications: questions, controls };
}

export function shouldSkipPreferences(intent: Intent, schema: PreferenceSchema, values: PreferenceValues) {
  const known = { ...intent.constraints, ...intent.preferences, ...values };
  return intent.clarifications.every(({ id }) => Object.hasOwn(known, id))
    && hasRequiredPreferences(schema, known);
}

export function hasRequiredPreferences(schema: PreferenceSchema, values: PreferenceValues) {
  return schema.controls.every(({ id, required }) => !required || hasPreferenceValue(values[id]));
}

export function updatePreference(values: PreferenceValues, id: string, value?: PreferenceValue): PreferenceValues {
  return { ...values, [id]: value ?? "" };
}

export function rankProject(project: Project) {
  return rankContent(project, project.discovery);
}

export function moveItem<T>(items: T[], from: number, direction: number): T[] {
  const to = from + direction;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return items;
  const updated = [...items];
  [updated[from], updated[to]] = [updated[to], updated[from]];
  return updated;
}

export function markdownFor(outcome: Outcome, referenceFor: (id: string) => string) {
  const references = (ids: string[]) => ids.length ? [`Sources: ${ids.map(referenceFor).join(", ")}`] : [];
  return [
    `# ${outcome.title}`,
    ...outcome.sections.flatMap((section) => [
      `## ${section.title}`,
      ...references(section.supportingContentIds),
      ...section.items.flatMap((item) => [
        `### ${item.title}`,
        ...(item.description ? [item.description] : []),
        ...references(item.supportingContentIds),
        ...item.tasks.flatMap((task) => [
          `- [${task.completed ? "x" : " "}] ${task.title}${task.description ? ` — ${task.description}` : ""}`,
          ...references(task.supportingContentIds).map((source) => `  ${source}`),
        ]),
      ]),
    ]),
  ].join("\n\n");
}
