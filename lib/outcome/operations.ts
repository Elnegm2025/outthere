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

export type OutcomeOrigin = "generated" | "user";

type WithOrigin<T> = T & { origin?: OutcomeOrigin };

function isUserTask(task: OutcomeTask): boolean {
  const origin = (task as WithOrigin<OutcomeTask>).origin;
  if (origin === "user") return true;
  if (origin === "generated") return false;
  return !task.id.startsWith("task-unit-");
}

function isUserItem(item: OutcomeItem): boolean {
  const origin = (item as WithOrigin<OutcomeItem>).origin;
  if (origin === "user") return true;
  if (origin === "generated") return false;
  return !item.id.startsWith("item-unit-");
}

function isUserSection(section: OutcomeSection, rebuiltSectionIds: Set<string>): boolean {
  const origin = (section as WithOrigin<OutcomeSection>).origin;
  if (origin === "user") return true;
  return !rebuiltSectionIds.has(section.id);
}

function markUserTask(task: OutcomeTask): OutcomeTask {
  return { ...task, origin: "user" } as WithOrigin<OutcomeTask>;
}

function markUserItem(item: OutcomeItem): OutcomeItem {
  return { ...item, origin: "user" } as WithOrigin<OutcomeItem>;
}

function markUserSection(section: OutcomeSection): OutcomeSection {
  return {
    ...section,
    items: section.items.map(markUserItem),
    origin: "user",
  } as WithOrigin<OutcomeSection>;
}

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
  const trackedItem = markUserItem(item);
  return {
    ...outcome,
    sections: outcome.sections.map((section) =>
      section.id === sectionId
        ? recomputeSectionEvidence({ ...section, items: [...section.items, trackedItem] })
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
        item.id === itemId ? markUserItem({ ...item, ...patch }) : item,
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
        next.splice(insertAt, 0, markUserItem(itemToMove));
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
  const trackedReplacement = markUserItem(replacement);
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const items = section.items.map((item) =>
        item.id === itemId ? trackedReplacement : item,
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
  const trackedTask = markUserTask(task);
  return {
    ...outcome,
    sections: outcome.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const items = section.items.map((item) =>
        item.id === itemId ? { ...item, tasks: [...item.tasks, trackedTask] } : item,
      );
      return recomputeSectionEvidence({ ...section, items });
    }),
  };
}

export function addOutcomeSection(outcome: Outcome, section: OutcomeSection): Outcome {
  return {
    ...outcome,
    sections: [...outcome.sections, recomputeSectionEvidence(markUserSection(section))],
  };
}

export function removeOutcomeSection(outcome: Outcome, sectionId: string): Outcome {
  return {
    ...outcome,
    sections: outcome.sections.filter((s) => s.id !== sectionId),
  };
}

export function mergeOutcomePreservingEdits(
  previous: Outcome | null,
  rebuilt: Outcome,
): Outcome {
  if (!previous) return rebuilt;

  const completedTaskIds = new Set<string>();
  const userTasksByItemId = new Map<string, OutcomeTask[]>();
  const prevSectionById = new Map<string, OutcomeSection>();
  const userItemsBySectionId = new Map<string, OutcomeItem[]>();
  const userEditedItemById = new Map<string, OutcomeItem>();

  for (const section of previous.sections) {
    prevSectionById.set(section.id, section);
    const userItems: OutcomeItem[] = [];
    for (const item of section.items) {
      if (isUserItem(item)) {
        userItems.push(item);
        userEditedItemById.set(item.id, item);
      }
      const extraTasks: OutcomeTask[] = [];
      for (const task of item.tasks) {
        if (task.completed) completedTaskIds.add(task.id);
        if (isUserTask(task)) extraTasks.push(task);
      }
      if (extraTasks.length > 0) {
        userTasksByItemId.set(item.id, extraTasks);
      }
    }
    if (userItems.length > 0) {
      userItemsBySectionId.set(section.id, userItems);
    }
  }

  const rebuiltSectionIds = new Set(rebuilt.sections.map((s) => s.id));
  const mergedSections: OutcomeSection[] = rebuilt.sections.map((section) => {
    const mergedItems: OutcomeItem[] = [];
    const includedItemIds = new Set<string>();

    for (const generatedItem of section.items) {
      const userEdited = userEditedItemById.get(generatedItem.id);
      if (userEdited) {
        mergedItems.push(userEdited);
        includedItemIds.add(userEdited.id);
        continue;
      }

      const existingUserTasks = userTasksByItemId.get(generatedItem.id) ?? [];
      const generatedTaskIds = new Set(generatedItem.tasks.map((t) => t.id));
      const mergedTasks: OutcomeTask[] = [
        ...generatedItem.tasks.map((task) =>
          completedTaskIds.has(task.id) ? { ...task, completed: true } : task,
        ),
        ...existingUserTasks.filter((t) => !generatedTaskIds.has(t.id)),
      ];

      mergedItems.push({ ...generatedItem, tasks: mergedTasks });
      includedItemIds.add(generatedItem.id);
    }

    // Re-attach user-added items that belonged to this section
    for (const userItem of userItemsBySectionId.get(section.id) ?? []) {
      if (!includedItemIds.has(userItem.id)) {
        mergedItems.push(userItem);
        includedItemIds.add(userItem.id);
      }
    }

    return recomputeSectionEvidence({
      ...section,
      items: mergedItems,
    });
  });

  // Preserve custom user sections intact
  for (const prevSection of previous.sections) {
    if (isUserSection(prevSection, rebuiltSectionIds)) {
      mergedSections.push(recomputeSectionEvidence(prevSection));
    }
  }

  return {
    ...rebuilt,
    sections: mergedSections,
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
  const rebuilt = buildOutcome(updatedProject, ranking);
  const preservedOutcome = mergeOutcomePreservingEdits(project.outcome, rebuilt);

  return {
    ...updatedProject,
    outcome: preservedOutcome,
    updatedAt: now,
  };
}
