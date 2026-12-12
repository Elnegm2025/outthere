import type { Outcome, Project, SocialContent } from "@/lib/contracts";
import { buildOutcome } from "../../lib/outcome/builder";
import { mergeOutcomePreservingEdits } from "../../lib/outcome/operations";
import { rankProject } from "./journey";

export type PersonalNote = { id: string; text: string };
export type OutcomeWithNotes = Outcome & {
  personalNotes?: PersonalNote[];
  removedItemIds?: string[];
  itemOrder?: Record<string, string[]>;
};

export function refreshProjectOutcome(project: Project) {
  if (!project.discovery.content.length) throw new Error("Discover a supporting post before refreshing your outcome.");
  const previous = project.outcome ? separatePersonalNotes(project.outcome) : null;
  const rebuilt = buildOutcome(project, rankProject(project));
  const merged = mergeOutcomePreservingEdits(previous, rebuilt);
  const removed = new Set(previous?.removedItemIds);
  const itemOrder = previous?.itemOrder;
  const outcome: OutcomeWithNotes = {
    ...merged,
    personalNotes: previous?.personalNotes,
    removedItemIds: previous?.removedItemIds,
    itemOrder,
    sections: merged.sections.map((section) => {
      const items = section.items.filter((item) => !removed.has(item.id));
      const order = itemOrder?.[section.id];
      if (order) {
        const positions = new Map(order.map((id, index) => [id, index]));
        items.sort((left, right) => (positions.get(left.id) ?? Infinity) - (positions.get(right.id) ?? Infinity));
      }
      return {
        ...section, items,
        supportingContentIds: [...new Set(items.flatMap((item) => [
          ...item.supportingContentIds, ...item.tasks.flatMap((task) => task.supportingContentIds),
        ]))],
      };
    }),
  };
  return { ...project, outcome };
}

export function selectOutcomeSource(content: SocialContent[], selected: string) {
  return content.find((post) => post.id === selected) ?? content[0];
}

export function separatePersonalNotes(outcome: OutcomeWithNotes) {
  const personalNotes = [...(outcome.personalNotes ?? [])];
  const sections = outcome.sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (item.supportingContentIds.length > 0) return true;
      personalNotes.push({
        id: item.id,
        text: [item.title, item.description, ...item.tasks.map((task) =>
          `[${task.completed ? "x" : " "}] ${task.title}${task.description ? ` — ${task.description}` : ""}`,
        )].filter(Boolean).join("\n"),
      });
      return false;
    }),
  }));
  return { ...outcome, sections, personalNotes };
}
