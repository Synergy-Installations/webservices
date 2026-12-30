/**
 * A Vorlage while it is being changed — pure, so it can be tested without
 * React. Steps and tasks get an `id` for the page only.
 */
import type {
  TemplateCondition,
  TemplateStepDefinition,
} from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
import type { TemplateContent } from "@com.synergy/frontend-backend-dashboard/templates/templateList";

export interface DraftTask {
  id: number;
  title: string;
  when: TemplateCondition | null;
  needsPhoto: boolean;
}

export type DraftStep = Omit<TemplateStepDefinition, "tasks" | "when"> & {
  id: number;
  when: TemplateCondition | null;
  tasks: DraftTask[];
};

export interface TemplateDraft {
  name: string;
  description: string;
  steps: DraftStep[];
}

let lastId = 0;
const nextId = () => ++lastId;

export const emptyTask = (): DraftTask => ({
  id: nextId(),
  title: "",
  when: null,
  needsPhoto: false,
});

export const emptyStep = (): DraftStep => ({
  id: nextId(),
  key: "",
  title: "",
  when: null,
  tasks: [],
  phase: null,
  meaning: "",
  customer: "",
  informCustomer: false,
});

export const draftOf = (template: TemplateContent): TemplateDraft => ({
  name: template.name,
  description: template.description,
  steps: template.steps.map((step) => ({
    ...step,
    id: nextId(),
    when: step.when ?? null,
    tasks: step.tasks.map((task) => ({
      id: nextId(),
      title: task.title,
      when: task.when ?? null,
      needsPhoto: !!task.needsPhoto,
    })),
  })),
});

/** What is saved: without the ids, and without tasks that say nothing. */
export const contentOfDraft = (draft: TemplateDraft): TemplateContent => ({
  name: draft.name.trim(),
  description: draft.description.trim(),
  steps: draft.steps.map(({ id: _id, tasks, ...step }) => ({
    ...step,
    title: step.title.trim(),
    tasks: tasks
      .filter((task) => task.title.trim())
      .map(({ id: _taskId, ...task }) => ({
        ...task,
        title: task.title.trim(),
      })),
  })),
});

export const isSameContent = (a: TemplateDraft, b: TemplateDraft): boolean =>
  JSON.stringify(contentOfDraft(a)) === JSON.stringify(contentOfDraft(b));

/** The list with one entry a place further up or down. */
export function movedEntry<T extends { id: number }>(
  list: readonly T[],
  id: number,
  direction: "up" | "down"
): T[] {
  const from = list.findIndex((entry) => entry.id === id);
  const to = from + (direction === "up" ? -1 : 1);
  const next = [...list];
  if (from === -1 || to < 0 || to >= list.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
