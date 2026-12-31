/**
 * „Alle Aufgaben“ — pure. Tasks that stand for themselves, with or without a
 * project, and next to them the tasks of the steps, which keep living in
 * their step (orders/stepTasks.ts). The database is in taskStore.ts.
 */
import {
  type AccessContext,
  canReadAllSubmitContent,
  isOfficeStaff,
} from "../auth/access";
import type { StoredFile } from "../auth/submitInput";
import { dayAfter } from "../offers/offer";
import { isDayKey, isDocumentId, isObject, readText } from "../platform/inputs";
import { typoKeysOf, wordsOf } from "../platform/searchText";

export const TASK_STATES = {
  open: "Offen",
  doing: "In Arbeit",
  done: "Erledigt",
} as const;
export type TaskState = keyof typeof TASK_STATES;

export const TASK_REPEATS = {
  daily: "Jeden Tag",
  weekdays: "Montag bis Freitag",
  weekly: "Jede Woche",
  twoWeeks: "Alle zwei Wochen",
  monthly: "Jeden Monat",
  quarterly: "Jedes Vierteljahr",
  yearly: "Jedes Jahr",
} as const;
export type TaskRepeat = keyof typeof TASK_REPEATS;

export const FREE_TASK_LIMITS = {
  title: 200,
  note: 4_000,
  photos: 20,
} as const;

/** What a person types. */
export interface TaskInput {
  title: string;
  note: string;
  submitId: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  /** Needs a due date: the next one is counted from it. */
  repeat: TaskRepeat | null;
}

export const EMPTY_TASK: TaskInput = {
  title: "",
  note: "",
  submitId: null,
  assigneeId: null,
  dueDate: null,
  repeat: null,
};

export type TaskErrors = Partial<Record<keyof TaskInput, string>>;

const isKeyOf = <T extends object>(list: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(list, key);

export function parseTask(
  body: unknown
): { value: TaskInput } | { errors: TaskErrors } {
  const input = isObject(body) ? body : {};
  const errors: TaskErrors = {};
  const title = readText(input.title).replace(/\s+/g, " ");
  if (!title) errors.title = "Bitte schreiben, was zu tun ist.";
  else if (title.length > FREE_TASK_LIMITS.title) {
    errors.title = `Bitte höchstens ${FREE_TASK_LIMITS.title} Zeichen. Der Rest passt in die Notiz.`;
  }
  const note = readText(input.note);
  if (note.length > FREE_TASK_LIMITS.note) {
    errors.note = `Bitte höchstens ${FREE_TASK_LIMITS.note} Zeichen.`;
  }
  const idOf = (key: "submitId" | "assigneeId", message: string) => {
    if (!input[key]) return null;
    if (isDocumentId(input[key])) return input[key] as string;
    errors[key] = message;
    return null;
  };
  const submitId = idOf("submitId", "Diese Anfrage gibt es nicht.");
  const assigneeId = idOf("assigneeId", "Diese Person gibt es nicht.");
  const dueDate = input.dueDate ? input.dueDate : null;
  if (dueDate !== null && !isDayKey(dueDate)) {
    errors.dueDate = "Bitte einen Tag wählen.";
  }
  const repeat = isKeyOf(TASK_REPEATS, input.repeat) ? input.repeat : null;
  if (repeat && !dueDate) {
    errors.dueDate = "Was sich wiederholt, braucht einen ersten Tag.";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      title,
      note,
      submitId,
      assigneeId,
      dueDate: dueDate as string | null,
      repeat,
    },
  };
}

/** Same day in a later month; the last one if that month is shorter. */
function monthsAfter(day: string, months: number, wanted: number): string {
  const [year, month] = day.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)
  ).getUTCDate();
  first.setUTCDate(Math.min(wanted, last));
  return first.toISOString().slice(0, 10);
}

const MONTHS: Partial<Record<TaskRepeat, number>> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};
const DAYS: Partial<Record<TaskRepeat, number>> = {
  daily: 1,
  weekdays: 1,
  weekly: 7,
  twoWeeks: 14,
};

const isWeekend = (day: string): boolean =>
  [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/**
 * When a repeated task is due again: the first day of its rhythm after
 * today, so that a task somebody forgot for weeks comes back once.
 */
export function nextDueDate(
  {
    dueDate,
    repeat,
    dayOfMonth,
  }: {
    dueDate: string;
    repeat: TaskRepeat;
    /** The day it began with; the 31st stays the 31st after February. */
    dayOfMonth: number;
  },
  today: string
): string {
  const months = MONTHS[repeat];
  let next = dueDate;
  // Bounded: a day of long ago is not counted up for ever.
  for (let times = 1; times <= 4_000; times++) {
    next = months
      ? monthsAfter(dueDate, months * times, dayOfMonth)
      : dayAfter(dueDate, DAYS[repeat]! * times);
    if (next > today && !(repeat === "weekdays" && isWeekend(next))) break;
  }
  return next;
}

/** For „Suche“. */
export const taskKeys = ({
  title,
  note,
}: Pick<TaskInput, "title" | "note">) => {
  const names = wordsOf([title], 40);
  return { words: wordsOf([title, note], 200), typoKeys: typoKeysOf(names) };
};

// --- Who sees and does what

type Viewer = Pick<AccessContext, "accessRights" | "dbUserId" | "isAdmin">;
interface TaskPeople {
  submitId?: unknown;
  createdBy: unknown;
  assigneeId?: unknown;
}

const isMine = (ctx: Viewer, task: TaskPeople): boolean =>
  [task.createdBy, task.assigneeId].some(
    (person) => !!person && String(person) === ctx.dbUserId
  );

/**
 * Who made it and who is responsible always see it. Else a task of a project
 * is for the office people who may read the project, never for the customer;
 * one without a project for whoever reads every Anfrage.
 */
export function canSeeTask(
  ctx: AccessContext,
  task: TaskPeople,
  canReadProject: boolean
): boolean {
  if (isMine(ctx, task)) return true;
  return task.submitId
    ? canReadProject && isOfficeStaff(ctx)
    : canReadAllSubmitContent(ctx, "steps");
}

/** Changes and deletes it: who made it, and the office that sees it. */
export const canEditTask = (ctx: Viewer, task: TaskPeople): boolean =>
  String(task.createdBy) === ctx.dbUserId || isOfficeStaff(ctx);

/** Sets its state: also who is responsible. */
export const canTickTask = (ctx: Viewer, task: TaskPeople): boolean =>
  canEditTask(ctx, task) || isMine(ctx, task);

// --- The list

export interface TaskRow {
  /** „task:<id>“, „step:<id>“ or „step:<id>:<task>“ */
  key: string;
  kind: "task" | "stepTask" | "step";
  /** Of the task; of the step for its tasks. */
  id: string;
  /** Only `stepTask`: the task in the step. */
  taskId: string | null;
  title: string;
  note: string;
  submitId: string | null;
  /** null: without a project, or one the person may not open. */
  projectName: string | null;
  /** Of the step it stands in. */
  stepTitle: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  repeat: TaskRepeat | null;
  state: TaskState;
  photos: StoredFile[];
  /** Came out of this Abnahmeprotokoll; there the photos open. */
  acceptanceId: string | null;
  needsPhoto: boolean;
  mayEdit: boolean;
  mayTick: boolean;
  /** ISO date. */
  doneAt: string | null;
  revision: number;
}

export const DUE_FILTERS = {
  any: "Jede Frist",
  overdue: "Überfällig",
  today: "Bis heute",
  week: "Nächste 7 Tage",
  none: "Ohne Frist",
} as const;
export type DueFilter = keyof typeof DUE_FILTERS;

export const PROJECT_FILTERS = {
  any: "Mit und ohne Projekt",
  with: "Mit Projekt",
  without: "Ohne Projekt",
} as const;
export type ProjectFilter = keyof typeof PROJECT_FILTERS;

export interface TaskFilters {
  /** „me“, „nobody“, „all“ or the id of a person. */
  who: string;
  due: DueFilter;
  project: ProjectFilter;
  done: boolean;
}

export const DEFAULT_TASK_FILTERS: TaskFilters = {
  who: "me",
  due: "any",
  project: "any",
  done: false,
};

/** From the address or from what the browser remembered. */
export function readTaskFilters(value: unknown): TaskFilters {
  const input = isObject(value) ? value : {};
  const who = readText(input.who);
  return {
    who:
      ["me", "nobody", "all"].includes(who) || isDocumentId(who) ? who : "me",
    due: isKeyOf(DUE_FILTERS, input.due) ? input.due : "any",
    project: isKeyOf(PROJECT_FILTERS, input.project) ? input.project : "any",
    done: input.done === true || input.done === "1",
  };
}

export const TASK_LIST_LIMIT = 300;
/** Done ones stay on the board that long. */
export const DONE_DAYS = 14;

/** What is due first; without a date at the end; done ones by when. */
export const sortTaskRows = (rows: readonly TaskRow[]): TaskRow[] =>
  [...rows].sort(
    (a, b) =>
      Number(a.state === "done") - Number(b.state === "done") ||
      (b.doneAt ?? "").localeCompare(a.doneAt ?? "") ||
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
      (a.projectName ?? "").localeCompare(b.projectName ?? "", "de") ||
      a.title.localeCompare(b.title, "de")
  );
