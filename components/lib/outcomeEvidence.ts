import type { Outcome, SocialContent } from "@/lib/contracts";

export type PersonalNote = { id: string; text: string };
export type OutcomeWithNotes = Outcome & { personalNotes?: PersonalNote[] };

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
