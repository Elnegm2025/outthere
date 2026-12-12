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

type TrackedOutcome = Outcome & {
  deletedItemIds?: string[];
  deletedSectionIds?: string[];
};

function getDeletedItemIds(outcome: Outcome): string[] {
  const raw = (outcome as TrackedOutcome).deletedItemIds;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
}

function getDeletedSectionIds(outcome: Outcome): string[] {
  const raw = (outcome as TrackedOutcome).deletedSectionIds;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
}

function withTombstones(
  outcome: Outcome,
  deletedItemIds: string[],
  deletedSectionIds: string[],
): Outcome {
  const next: TrackedOutcome = { ...outcome };
  const uniqueItems = Array.from(new Set(deletedItemIds));
  const uniqueSections = Array.from(new Set(deletedSectionIds));
  if (uniqueItems.length > 0) {
    next.deletedItemIds = uniqueItems;
  } else {
    delete next.deletedItemIds;
  }
  if (uniqueSections.length > 0) {
    next.deletedSectionIds = uniqueSections;
  } else {
    delete next.deletedSectionIds;
  }
  return next;
}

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
  const deletedItemIds = getDeletedItemIds(outcome).filter((id) => id !== item.id);
  const deletedSectionIds = getDeletedSectionIds(outcome);
  return withTombstones(
    {
      ...outcome,
      sections: outcome.sections.map((section) =>
        section.id === sectionId
          ? recomputeSectionEvidence({ ...section, items: [...section.items, trackedItem] })
          : section,
      ),
    },
    deletedItemIds,
    deletedSectionIds,
  );
}

export function removeOutcomeItem(
  outcome: Outcome,
  sectionId: string,
  itemId: string,
): Outcome {
  const existed = outcome.sections.some(
    (section) => section.id === sectionId && section.items.some((item) => item.id === itemId),
  );
  const deletedItemIds = existed
    ? [...getDeletedItemIds(outcome), itemId]
    : getDeletedItemIds(outcome);
  const deletedSectionIds = getDeletedSectionIds(outcome);
  return withTombstones(
    {
      ...outcome,
      sections: outcome.sections.map((section) =>
        section.id === sectionId
          ? recomputeSectionEvidence({
              ...section,
              items: section.items.filter((item) => item.id !== itemId),
            })
          : section,
      ),
    },
    deletedItemIds,
    deletedSectionIds,
  );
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
  const deletedItemIds = getDeletedItemIds(outcome).filter((id) => id !== replacement.id);
  if (itemId !== replacement.id) {
    deletedItemIds.push(itemId);
  }
  const deletedSectionIds = getDeletedSectionIds(outcome);
  return withTombstones(
    {
      ...outcome,
      sections: outcome.sections.map((section) => {
        if (section.id !== sectionId) return section;
        const items = section.items.map((item) =>
          item.id === itemId ? trackedReplacement : item,
        );
        return recomputeSectionEvidence({ ...section, items });
      }),
    },
    deletedItemIds,
    deletedSectionIds,
  );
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
  const deletedItemIds = getDeletedItemIds(outcome);
  const deletedSectionIds = getDeletedSectionIds(outcome).filter((id) => id !== section.id);
  return withTombstones(
    {
      ...outcome,
      sections: [...outcome.sections, recomputeSectionEvidence(markUserSection(section))],
    },
    deletedItemIds,
    deletedSectionIds,
  );
}

export function removeOutcomeSection(outcome: Outcome, sectionId: string): Outcome {
  const existed = outcome.sections.some((s) => s.id === sectionId);
  const deletedItemIds = getDeletedItemIds(outcome);
  const deletedSectionIds = existed
    ? [...getDeletedSectionIds(outcome), sectionId]
    : getDeletedSectionIds(outcome);
  return withTombstones(
    {
      ...outcome,
      sections: outcome.sections.filter((s) => s.id !== sectionId),
    },
    deletedItemIds,
    deletedSectionIds,
  );
}

export function mergeOutcomePreservingEdits(
  previous: Outcome | null,
  rebuilt: Outcome,
): Outcome {
  if (!previous) return rebuilt;

  const deletedItemIds = getDeletedItemIds(previous);
  const deletedSectionIds = getDeletedSectionIds(previous);
  const deletedItemSet = new Set(deletedItemIds);
  const deletedSectionSet = new Set(deletedSectionIds);

  const completedTaskIds = new Set<string>();
  const userTasksByItemId = new Map<string, OutcomeTask[]>();
  const prevSectionById = new Map<string, OutcomeSection>();
  const prevItemSectionById = new Map<string, string>();
  const userItemsBySectionId = new Map<string, OutcomeItem[]>();
  const userItemSectionById = new Map<string, string>();
  const userEditedItemById = new Map<string, OutcomeItem>();

  for (const section of previous.sections) {
    if (deletedSectionSet.has(section.id)) continue;
    prevSectionById.set(section.id, section);
    const userItems: OutcomeItem[] = [];
    for (const item of section.items) {
      if (deletedItemSet.has(item.id)) continue;
      if (!prevItemSectionById.has(item.id)) {
        prevItemSectionById.set(item.id, section.id);
      }
      if (isUserItem(item)) {
        userItems.push(item);
        userEditedItemById.set(item.id, item);
        userItemSectionById.set(item.id, section.id);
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

  const survivingRebuiltSections = rebuilt.sections.filter((s) => !deletedSectionSet.has(s.id));
  const rebuiltSectionIds = new Set(survivingRebuiltSections.map((s) => s.id));
  const rebuiltItemIdsBySection = new Map<string, Set<string>>(
    survivingRebuiltSections.map((s) => [s.id, new Set(s.items.map((item) => item.id))]),
  );

  // If ranking moved a previously kept recommendation into a section the user deleted,
  // rescue it back into its previous surviving section so its custom tasks/edits aren't lost.
  const rescuedItemsBySectionId = new Map<string, OutcomeItem[]>();
  for (const section of rebuilt.sections) {
    if (!deletedSectionSet.has(section.id)) continue;
    for (const generatedItem of section.items) {
      if (deletedItemSet.has(generatedItem.id)) continue;
      const targetSectionId = prevItemSectionById.get(generatedItem.id);
      const targetIds = targetSectionId ? rebuiltItemIdsBySection.get(targetSectionId) : undefined;
      if (targetSectionId && targetIds && !targetIds.has(generatedItem.id)) {
        const list = rescuedItemsBySectionId.get(targetSectionId) ?? [];
        list.push(generatedItem);
        rescuedItemsBySectionId.set(targetSectionId, list);
        targetIds.add(generatedItem.id);
      }
    }
  }

  const mergedSections: OutcomeSection[] = survivingRebuiltSections.map((section) => {
    const candidatesById = new Map<string, OutcomeItem[]>();
    const generatedOrder: string[] = [];
    const usedUserEditIds = new Set<string>();

    const enqueueCandidate = (item: OutcomeItem) => {
      const queue = candidatesById.get(item.id) ?? [];
      queue.push(item);
      candidatesById.set(item.id, queue);
    };

    const sectionGeneratedItems = [
      ...section.items,
      ...(rescuedItemsBySectionId.get(section.id) ?? []),
    ];

    for (const generatedItem of sectionGeneratedItems) {
      if (deletedItemSet.has(generatedItem.id)) continue;

      // If the user moved this item into a different section, do not duplicate it back here
      const movedToSection = userItemSectionById.get(generatedItem.id);
      if (movedToSection && movedToSection !== section.id) continue;

      const userEdited = userEditedItemById.get(generatedItem.id);
      if (userEdited && !usedUserEditIds.has(userEdited.id)) {
        usedUserEditIds.add(userEdited.id);
        enqueueCandidate(userEdited);
        generatedOrder.push(userEdited.id);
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

      enqueueCandidate({ ...generatedItem, tasks: mergedTasks });
      generatedOrder.push(generatedItem.id);
    }

    // Include user-added / moved items belonging to this section
    for (const userItem of userItemsBySectionId.get(section.id) ?? []) {
      if (!deletedItemSet.has(userItem.id) && !usedUserEditIds.has(userItem.id) && !candidatesById.has(userItem.id)) {
        enqueueCandidate(userItem);
      }
    }

    // Preserve the user's exact ordering for items that already existed in this section,
    // then append any newly generated items in their newly ranked order.
    const mergedItems: OutcomeItem[] = [];
    const prevSection = prevSectionById.get(section.id);

    const shiftCandidate = (id: string): OutcomeItem | undefined => {
      const queue = candidatesById.get(id);
      if (!queue || queue.length === 0) return undefined;
      return queue.shift();
    };

    if (prevSection) {
      for (const prevItem of prevSection.items) {
        const candidate = shiftCandidate(prevItem.id);
        if (candidate) {
          mergedItems.push(candidate);
        }
      }
    }

    for (const id of generatedOrder) {
      const candidate = shiftCandidate(id);
      if (candidate) {
        mergedItems.push(candidate);
      }
    }

    for (const queue of candidatesById.values()) {
      while (queue.length > 0) {
        const candidate = queue.shift();
        if (candidate) {
          mergedItems.push(candidate);
        }
      }
    }

    return recomputeSectionEvidence({
      ...section,
      items: mergedItems,
    });
  });

  // Preserve custom user sections intact (unless explicitly deleted)
  for (const prevSection of previous.sections) {
    if (!deletedSectionSet.has(prevSection.id) && isUserSection(prevSection, rebuiltSectionIds)) {
      mergedSections.push(recomputeSectionEvidence(prevSection));
    }
  }

  return withTombstones(
    {
      ...rebuilt,
      sections: mergedSections,
    },
    deletedItemIds,
    deletedSectionIds,
  );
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
