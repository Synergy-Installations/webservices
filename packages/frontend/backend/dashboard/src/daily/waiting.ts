/**
 * „Wartet auf Sie“: what stands still until this person decides something —
 * pure. The list is read in waitingStore.ts.
 */
export const WAITING_KINDS = {
  teamAnswer: "Termin bestätigen",
  teamDeclined: "Team hat abgesagt",
  extraCheck: "Zusatzleistung prüfen",
  extraReturned: "Zusatzleistung ergänzen",
  requestCheck: "Angefordertes ansehen",
  offerRelease: "Angebot freigeben",
  invoiceRelease: "Rechnung freigeben",
  paymentReminder: "An Zahlung erinnern",
} as const;
export type WaitingKind = keyof typeof WAITING_KINDS;

export interface WaitingEntry {
  key: string;
  kind: WaitingKind;
  /** Of the project. */
  title: string;
  detail: string;
  path: string;
  /** ISO date. */
  since: string;
}

export const WAITING_LIMIT = 50;

const order = Object.keys(WAITING_KINDS);

/** Appointments first, then what waits longest. */
export const sortWaiting = (entries: readonly WaitingEntry[]): WaitingEntry[] =>
  [...entries].sort(
    (a, b) =>
      Number(!a.kind.startsWith("team")) - Number(!b.kind.startsWith("team")) ||
      a.since.localeCompare(b.since) ||
      order.indexOf(a.kind) - order.indexOf(b.kind)
  );

/** A longer text in one line. */
export const oneLine = (text: string, max = 90): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};
