/**
 * The overview on /dashboard as cards: the Anfragen grouped by their status
 * (the current step) — pure, so it can be tested without React.
 */
import {
  SUBMIT_SOURCE_LABELS,
  submitSourceOf,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { templateStepPosition } from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  getSubmitCreatedAt,
  getSubmitStatusFilterKey,
  getSubmitStatusView,
} from "./submitFilters";

/** Cards per status group before "Alle anzeigen". */
export const GROUP_PREVIEW_COUNT = 6;

export interface StatusGroup<T> {
  /** Filter key (see getSubmitStatusFilterKey). */
  key: string;
  label: string;
  color: string;
  /** "none": Anfragen without a current step. */
  source: "step" | "none";
  /** Newest first. */
  submits: T[];
}

/** Step titles that mean the work is over; their group comes last. */
const DONE_PATTERN =
  /\b(abgeschlossen|fertig|erledigt|beendet|storniert|abgesagt|archiv)/i;

export const isDoneStatusLabel = (label: string): boolean =>
  DONE_PATTERN.test(label);

/** The steps of the Vorlagen in the order of the work. */
type StepOrder = Parameters<typeof templateStepPosition>[1];

type GroupName = Pick<StatusGroup<unknown>, "label" | "source">;

/**
 * Order of the groups: Anfragen without a current step first (nobody works
 * on them yet), then the steps of the templates in the order of the work,
 * own steps by name, finished ones last.
 */
const groupRank = (
  { label, source }: GroupName,
  steps: StepOrder | undefined
): number => {
  if (source === "none") return -1;
  if (isDoneStatusLabel(label)) return Infinity;
  return templateStepPosition(label, steps) ?? Number.MAX_SAFE_INTEGER;
};

const compareGroups = (
  a: GroupName,
  b: GroupName,
  steps: StepOrder | undefined
): number => {
  const [first, second] = [groupRank(a, steps), groupRank(b, steps)];
  return first === second
    ? a.label.localeCompare(b.label, "de")
    : first - second;
};

/** Newest first; Anfragen without a date at the end. */
export const sortNewestFirst = <T>(submits: T[]): T[] =>
  submits
    .map((submit, index) => ({
      submit,
      index,
      time: getSubmitCreatedAt(submit)?.getTime() ?? -Infinity,
    }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ submit }) => submit);

/** The Anfragen grouped by status, in the order of the overview. */
export const groupSubmitsByStatus = <T>(
  submits: T[],
  steps?: StepOrder
): StatusGroup<T>[] => {
  const groups = new Map<string, StatusGroup<T>>();
  for (const submit of sortNewestFirst(submits)) {
    const key = getSubmitStatusFilterKey(submit);
    const existing = groups.get(key);
    if (existing) {
      existing.submits.push(submit);
      continue;
    }
    const view = getSubmitStatusView(submit);
    groups.set(key, {
      key,
      label: view.label,
      color: view.color,
      source: view.source,
      submits: [submit],
    });
  }
  return Array.from(groups.values()).sort((a, b) =>
    compareGroups(a, b, steps)
  );
};

/** "1 Anfrage", "3 Anfragen" */
export const countLabel = (count: number): string =>
  count === 1 ? "1 Anfrage" : `${count} Anfragen`;

/**
 * "Eingang 10.12.2026", with the source when it is not the questionnaire:
 * "Eingang 10.12.2026 · PV-Konfigurator". Empty without a date.
 */
export const receivedLabel = (submit: unknown): string => {
  const date = getSubmitCreatedAt(submit);
  if (!date) return "";
  const day = new Intl.DateTimeFormat("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  const source = submitSourceOf(submit);
  return source === "funnel"
    ? `Eingang ${day}`
    : `Eingang ${day} · ${SUBMIT_SOURCE_LABELS[source]}`;
};
