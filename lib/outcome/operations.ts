import type {
  DiscoveryTask,
  Outcome,
  OutcomeItem,
  OutcomeSection,
  OutcomeTask,
  Project,
  RankedContent,
  Reaction,
} from "../contracts";
import { slugify } from "../intent/domains";
import { applyReaction } from "../ranking/reactions";
import { buildOutcome } from "./builder";

function recomputeSectionEvidence(section: OutcomeSection): OutcomeSection {
  const ids = new Set<string>();
  for (const item of section.items) {
    for (const id of item.supportingContentIds) ids.add(id);
    for (const task of item.tasks) {
      for (const id of task.supportingContentIds) ids.add(id);
    }
  }
  return {
    ...section,
    supportingContentIds: Array.from(ids),
  };
}

export function addOutcomeItem(
  outcome: Outcome,
  sectionId: string,
  item: OutcomeItem,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) =>
      section.id === sectionId
        ? recomputeSectionEvidence({ ...section, items: [...section.items, item] })
        : section,
    ),
  };
}

export function removeOutcomeItem(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) =>
      section.id === sectionId
        ? recomputeSectionEvidence({
            ...section,
            items: section.items.filter((item) => item.id !== itemId),
          })
        : section,
    ),
  };
}

export function updateOutcomeItem(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
  patch: Partial<Pick<OutcomeItem, "title" | "description" | "supportingContentIds" | "tasks">>,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const items = section.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      );
      return recomputeSectionEvidence({ ...section, items });
    }),
  };
}

export function reorderOutcomeItems(
  outcome: Outcome,
  sectionId: string,
  fromIndex: number,
  toIndex: number,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      if (
        fromIndex < 0 ||
        fromIndex >= section.items.length ||
        toIndex < 0 ||
        toIndex >= section.items.length ||
        fromIndex === toIndex
      ) {
        return section;
      }
      const next = [...section.items];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { ...section, items: next };
    }),
  };
}

export function moveOutcomeItem(
  outcome: Outcome,
  fromSectionId: string,
  toSectionId: string,
  itemId: string,
  toIndex?: number,
): Outcome {
  if (fromSectionId === toSectionId) return outcome;
  const sourceSection = outcome.sections.find((s) => s.id === fromSectionId);
  const itemToMove = sourceSection?.items.find((i) => i.id === itemId);
  if (!itemToMove) return outcome;

  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id === fromSectionId) {
        return recomputeSectionEvidence({
          ...section,
          items: section.items.filter((i) => i.id !== itemId),
        });
      }
      if (section.id === toSectionId) {
        const next = [...section.items];
        const insertAt =
          toIndex === undefined
            ? next.length
            : Math.max(0, Math.min(next.length, toIndex));
        next.splice(insertAt, 0, itemToMove);
        return recomputeSectionEvidence({ ...section, items: next });
      }
      return section;
    }),
  };
}

export function replaceOutcomeItem(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
  replacement: OutcomeItem,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const items = section.items.map((item) =>
        item.id === itemId ? replacement : item,
      );
      return recomputeSectionEvidence({ ...section, items });
    }),
  };
}

export function toggleOutcomeTask(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
  taskId: string,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      return {
        ...section,
        items: section.items.map((item) => {
          if (item.id !== itemId) return item;
          return {
            ...item,
            tasks: item.tasks.map((task) =>
              task.id === taskId ? { ...task, completed: !task.completed } : task,
            ),
          };
        }),
      };
    }),
  };
}

export function addOutcomeTask(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
  task: OutcomeTask,
): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const items = section.items.map((item) =>
        item.id === itemId ? { ...item, tasks: [...item.tasks, task] } : item,
      );
      return recomputeSectionEvidence({ ...section, items });
    }),
  };
}

export function addOutcomeSection(outcome: Outcome, section: OutcomeSection): Outcome {
  return {
    ...outcome,
    sections: [...outcome.sections, recomputeSectionEvidence(section)],
  };
}

export function removeOutcomeSection(outcome: Outcome, sectionId: string): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.filter((s) => s.id !== sectionId),
  };
}

export function requestItemAlternatives(
  project: Project,
  sectionId: string,
  itemId: string,
): { project: Project; reaction: Reaction; followUpTask: DiscoveryTask } {
  const section = project.outcome?.sections.find((s) => s.id === sectionId);
  const item = section?.items.find((i) => i.id === itemId);
  const label = item?.title ?? "selected recommendation";
  const primaryContentId = item?.supportingContentIds[0];
  const now = new Date().toISOString();

  const reaction: Reaction = {
    id: `rx-alt-${slugify(itemId)}-${Date.now()}`,
    type: "alternatives",
    contentId: primaryContentId,
    note: `Find alternatives to ${label}`,
    createdAt: now,
  };

  const followUpTask: DiscoveryTask = {
    id: `followup-item-alt-${slugify(itemId)}`,
    label: `Alternatives to ${label}`,
    objective: `Find genuine creator-backed replacements for "${label}" in ${project.intent.goal}.`,
    queries: [
      { strategy: "caption", text: `${label.toLowerCase()} alternative` },
      { strategy: "visual", text: `alternative option to ${label} for ${project.intent.goal}` },
    ],
  };

  const reacted = applyReaction(project, reaction);
  const hasTask = reacted.intent.discoveryTasks.some((t) => t.id === followUpTask.id);

  return {
    project: hasTask
      ? reacted
      : {
          ...reacted,
          intent: {
            ...reacted.intent,
            discoveryTasks: [...reacted.intent.discoveryTasks, followUpTask],
          },
        },
    reaction,
    followUpTask,
  };
}

export function refineOutcome(
  project: Project,
  ranking: RankedContent[],
  note: string,
): Project {
  const now = new Date().toISOString();
  const reaction: Reaction = {
    id: `rx-refine-${slugify(note || "update")}-${Date.now()}`,
    type: "refine",
    note: note.trim(),
    createdAt: now,
  };

  const updatedProject = applyReaction(project, reaction);
  const completedTaskIds = new Set<string>();
  if (project.outcome) {
    for (const section of project.outcome.sections) {
      for (const item of section.items) {
        for (const task of item.tasks) {
          if (task.completed) completedTaskIds.add(task.id);
        }
      }
    }
  }

  const rebuilt = buildOutcome(updatedProject, ranking);
  const preservedOutcome: Outcome = {
    ...rebuilt,
    sections: rebuilt.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({
        ...item,
        tasks: item.tasks.map((task) =>
          completedTaskIds.has(task.id) ? { ...task, completed: true } : task,
        ),
      })),
    })),
  };

  return {
    ...updatedProject,
    outcome: preservedOutcome,
    updatedAt: now,
  };
}
