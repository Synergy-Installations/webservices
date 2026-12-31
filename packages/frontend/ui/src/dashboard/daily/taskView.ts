/** „Alle Aufgaben“ as the person left it, in this browser — pure but for the storage. */
import {
  DEFAULT_TASK_FILTERS,
  readTaskFilters,
  type TaskFilters,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";

export interface TaskView extends TaskFilters {
  layout: "list" | "board";
}

export const STANDARD_VIEW: TaskView = {
  ...DEFAULT_TASK_FILTERS,
  layout: "list",
};

/** Each company has its own people and projects. */
const keyOf = (company: string) => `dashboard.tasks.${company}`;

export function readTaskView(stored: string | null): TaskView {
  try {
    const value = JSON.parse(stored ?? "null");
    return {
      ...readTaskFilters(value),
      layout: value?.layout === "board" ? "board" : "list",
    };
  } catch {
    return STANDARD_VIEW;
  }
}

/** Without storage (a private window) the standard is there each time. */
export function loadTaskView(company: string): TaskView {
  try {
    return readTaskView(window.localStorage.getItem(keyOf(company)));
  } catch {
    return STANDARD_VIEW;
  }
}

export function keepTaskView(company: string, view: TaskView): void {
  try {
    window.localStorage.setItem(keyOf(company), JSON.stringify(view));
  } catch {
    // Then it is not remembered.
  }
}
