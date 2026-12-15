/**
 * The overview on /dashboard as cards: the Anfragen grouped by their status
 * (the current step) — pure, so it can be tested without React.
 */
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

/**
 * Order of the groups: Anfragen without a current step first (nobody works
 * on them yet), finished ones last, the rest by name.
 */
const groupRank = (group: { label: string; source: string }): number =>
  group.source === "none" ? 0 : isDoneStatusLabel(group.label) ? 2 : 1;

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
export const groupSubmitsByStatus = <T>(submits: T[]): StatusGroup<T>[] => {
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
  return Array.from(groups.values()).sort(
    (a, b) =>
      groupRank(a) - groupRank(b) || a.label.localeCompare(b.label, "de")
  );
};

/** "1 Anfrage", "3 Anfragen" */
export const countLabel = (count: number): string =>
  count === 1 ? "1 Anfrage" : `${count} Anfragen`;

/** "Eingang 10.12.2026"; empty without a date. */
export const receivedLabel = (submit: unknown): string => {
  const date = getSubmitCreatedAt(submit);
  return date
    ? `Eingang ${new Intl.DateTimeFormat("de-AT", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(date)}`
    : "";
};
