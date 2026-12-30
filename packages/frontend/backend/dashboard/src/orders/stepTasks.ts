/**
 * Tasks to tick in the steps of an Anfrage — pure, no database. Who may see
 * and tick them: `canSeeStepTasks` in auth/access.ts. Every change touches
 * one task only (`tasks.$` in the updates below), so two people who tick at
 * the same moment do not undo each other.
 */
import type { StoredFile } from "../auth/submitInput";
import { isObject, omitFields, readText } from "../platform/inputs";

export const TASK_LIMITS = { tasks: 50, title: 300, photos: 20 } as const;

export interface StepTask {
  id: string;
  title: string;
  /** Place in the list. */
  order: number;
  /** Only complete with a photo. */
  needsPhoto: boolean;
  photos: StoredFile[];
  done: boolean;
  doneAt: Date | string | null;
  /** Mongo id of the user who ticked it. */
  doneBy: string | null;
}

export const newTask = (
  input: { title: string; needsPhoto?: boolean },
  order: number,
  id: string
): StepTask => ({
  id,
  title: input.title.trim().slice(0, TASK_LIMITS.title),
  order,
  needsPhoto: !!input.needsPhoto,
  photos: [],
  done: false,
  doneAt: null,
  doneBy: null,
});

export const newTasks = (
  inputs: readonly { title: string; needsPhoto?: boolean }[],
  nextId: () => string,
  firstOrder = 1
): StepTask[] =>
  inputs
    .slice(0, TASK_LIMITS.tasks)
    .map((input, index) => newTask(input, firstOrder + index, nextId()));

/** In the order of the list. */
export const sortTasks = <T extends { order?: number }>(
  tasks: readonly T[] | null | undefined
): T[] => [...(tasks ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** Title (and photo) of a task as someone typed it, or a sentence. */
export function parseTaskInput(
  body: unknown
): { title: string; needsPhoto: boolean } | { error: string } {
  const input = isObject(body) ? body : {};
  const title = readText(input.title);
  if (!title) return { error: "Bitte schreiben Sie, was zu tun ist." };
  if (title.length > TASK_LIMITS.title) {
    return {
      error: `Bitte kürzer, höchstens ${TASK_LIMITS.title} Zeichen.`,
    };
  }
  return { title, needsPhoto: input.needsPhoto === true };
}

export interface TaskCount {
  done: number;
  total: number;
  open: number;
  /** Tasks that need a photo and have none. */
  withoutPhoto: number;
}

export function countTasks(
  tasks:
    | readonly Pick<StepTask, "done" | "needsPhoto" | "photos">[]
    | null
    | undefined
): TaskCount {
  const list = tasks ?? [];
  const done = list.filter((task) => task.done).length;
  return {
    done,
    total: list.length,
    open: list.length - done,
    withoutPhoto: list.filter(
      (task) => task.needsPhoto && !(task.photos ?? []).length
    ).length,
  };
}

/** „3 von 5 erledigt“, empty without tasks. */
export const taskCountLabel = ({ done, total }: TaskCount): string =>
  total ? `${done} von ${total} erledigt` : "";

/** „2 Aufgaben sind noch offen.“, empty if none is. */
export const openTasksSentence = (open: number): string =>
  open === 0
    ? ""
    : open === 1
      ? "1 Aufgabe ist noch offen."
      : `${open} Aufgaben sind noch offen.`;

/** The update for one tick; matches the task by its id. */
export const tickUpdate = (
  done: boolean,
  by: string,
  at: Date
): Record<string, unknown> => ({
  "tasks.$.done": done,
  "tasks.$.doneAt": done ? at : null,
  "tasks.$.doneBy": done ? by : null,
});

/**
 * Moving a task up or down swaps the places of two tasks. Null at the ends
 * of the list or if the task is gone.
 */
export function swapTasks(
  tasks: readonly Pick<StepTask, "id" | "order">[],
  taskId: string,
  direction: "up" | "down"
): { id: string; order: number }[] | null {
  const sorted = sortTasks(tasks);
  const index = sorted.findIndex((task) => task.id === taskId);
  const other = sorted[index + (direction === "up" ? -1 : 1)];
  if (index === -1 || !other) return null;
  const task = sorted[index];
  // Two tasks added at the same moment may have the same place.
  const [low, high] =
    task.order === other.order
      ? [task.order, task.order + 0.5]
      : [Math.min(task.order, other.order), Math.max(task.order, other.order)];
  return direction === "up"
    ? [
        { id: task.id, order: low },
        { id: other.id, order: high },
      ]
    : [
        { id: other.id, order: low },
        { id: task.id, order: high },
      ];
}

interface TextNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

const contentOf = (node: unknown): TextNode[] =>
  isObject(node) && Array.isArray(node.content)
    ? (node.content as TextNode[])
    : [];

/** The text of a list item with nothing but one line of text, else null. */
function plainItem(item: unknown): string | null {
  const parts = contentOf(item);
  if (parts.length !== 1 || parts[0].type !== "paragraph") return null;
  const texts = contentOf(parts[0]);
  if (texts.some((node) => node.type !== "text")) return null;
  const title = texts
    .map((node) => String(node.text ?? ""))
    .join("")
    .trim();
  return title && title.length <= TASK_LIMITS.title ? title : null;
}

/**
 * Turns the bullet lists in the text of a step (TipTap JSON) into tasks. A
 * list with anything but plain lines stays in the text, and so does all
 * other text. `rest` is null if nothing is left.
 */
export function tasksFromDescription(description: unknown): {
  titles: string[];
  rest: { type: "doc"; content: unknown[] } | null;
} {
  const titles: string[] = [];
  const rest: unknown[] = [];
  for (const node of contentOf(description)) {
    const items = node.type === "bulletList" ? contentOf(node) : [];
    const lines = items.map(plainItem);
    if (lines.length && lines.every((line): line is string => line !== null)) {
      titles.push(...lines);
    } else {
      rest.push(node);
    }
  }
  const isBlank = rest.every(
    (node) => (node as TextNode).type === "paragraph" && !contentOf(node).length
  );
  return { titles, rest: isBlank ? null : { type: "doc", content: rest } };
}

/** What only the office and the people of a step get to see. */
export const INTERNAL_STEP_FIELDS = [
  "tasks",
  "dueDate",
  "assigneeId",
  "assigneeName",
  "templateKey",
] as const;

/**
 * A step as it leaves the server: without tasks, date and responsible person
 * for everybody who may not see them.
 */
export function stepForViewer<T extends object>(
  step: T,
  seesTasks: boolean
): Partial<T> {
  return (
    seesTasks
      ? omitFields(step, ["templateKey"])
      : omitFields(step, INTERNAL_STEP_FIELDS)
  ) as Partial<T>;
}
