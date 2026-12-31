/**
 * Where an Anfrage stands, for the header and the overview of its page —
 * pure, so it can be tested without React. The current step is the status;
 * the steps before it are done, the ones after it open.
 */
import { getSubmitStepView } from "../submitFilters";
import { isDoneStatusLabel } from "../submitOverview";
import {
  stepText,
  type StepText,
} from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";

export interface SubmitProgress {
  /** Title of the current step, "" without one. */
  current: string;
  currentStepId: string | null;
  /** The user may open the current step (it is in their list). */
  canOpenStep: boolean;
  /** The work is over: the step says so, or the office closed the project. */
  isDone: boolean;
  /** The office closed the project, at whatever step it was. */
  isClosed: boolean;
  /** Number of the current step and of all steps; null when not known. */
  position: number | null;
  total: number | null;
  previous: string | null;
  next: string | null;
  /** Part of the work (STEP_PHASES), for who does not see every step. */
  phase: number | null;
  hasSteps: boolean;
}

interface StepLike {
  _id?: unknown;
  title?: unknown;
}

const titleOf = (step: StepLike | undefined): string | null =>
  typeof step?.title === "string" && step.title.trim()
    ? step.title.trim()
    : null;

/**
 * `steps` are the steps the server gave this user. Only with
 * `seesAllSteps` they are the whole list and can be counted.
 */
export function getSubmitProgress({
  submit,
  steps,
  seesAllSteps,
  textOf = stepText,
}: {
  submit: any;
  steps: readonly StepLike[] | null | undefined;
  seesAllSteps: boolean;
  /** The texts with the changes of the office (useStepTexts). */
  textOf?: (title: string) => StepText;
}): SubmitProgress {
  const list = steps ?? [];
  const view = getSubmitStepView(submit);
  const isActive = view.source === "step";
  const current = isActive ? view.label : "";
  const currentStepId =
    isActive && submit?.currentStepId ? String(submit.currentStepId) : null;
  const index = currentStepId
    ? list.findIndex((step) => String(step._id) === currentStepId)
    : -1;
  const isCounted = seesAllSteps && index >= 0;
  const isClosed = !!submit?.isClosed;

  return {
    current,
    currentStepId,
    canOpenStep: index >= 0,
    isDone: isClosed || (isActive && isDoneStatusLabel(current)),
    isClosed,
    position: isCounted ? index + 1 : null,
    total: isCounted ? list.length : null,
    previous: isCounted ? titleOf(list[index - 1]) : null,
    // Nothing comes after a project that is closed.
    next: isCounted && !isClosed ? titleOf(list[index + 1]) : null,
    phase: isActive ? textOf(current).phase : null,
    hasSteps: list.length > 0,
  };
}

/** The line above the bar, e.g. "Schritt 3 von 9: Angebot". */
export function progressLabel(progress: SubmitProgress): string {
  if (!progress.current) {
    return progress.isClosed
      ? "Das Projekt ist abgeschlossen."
      : "Gerade läuft kein Schritt.";
  }
  return progress.position !== null && progress.total !== null
    ? `Schritt ${progress.position} von ${progress.total}: ${progress.current}`
    : `Aktueller Schritt: ${progress.current}`;
}

/** The badge next to the title: in one word where the Anfrage stands. */
export function progressBadge(progress: SubmitProgress): {
  label: string;
  tone: "neutral" | "info" | "success";
} {
  if (!progress.isDone) {
    return progress.current
      ? { label: "In Arbeit", tone: "info" }
      : { label: "Offen", tone: "neutral" };
  }
  // "Storniert" is over too, but nothing to be green about.
  return /\b(storniert|abgesagt)/i.test(progress.current)
    ? { label: progress.current, tone: "neutral" }
    : { label: "Abgeschlossen", tone: "success" };
}
