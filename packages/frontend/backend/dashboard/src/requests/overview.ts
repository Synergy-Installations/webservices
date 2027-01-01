/** „Warten auf Kunden“: every project where something is missing. Pure. */
import {
  countRequests,
  daysBetween,
  isLate,
  isOpen,
  type RequestCount,
  type RequestKind,
  type RequestTo,
  type StoredRequest,
} from "./request";

export interface WaitingProject {
  submitId: string;
  name: string;
  /** „3 von 5 da“ */
  count: RequestCount;
  /** What nobody has handed over yet, the longest waiting first. */
  missing: {
    _id: string;
    title: string;
    kind: RequestKind;
    to: RequestTo;
    dueDate: string | null;
    isLate: boolean;
    days: number;
  }[];
  /** Days since the oldest of them was asked for. */
  days: number;
  isLate: boolean;
  /** Handed over, and nobody has looked at it. */
  toCheck: number;
  /** Nobody is reminded by itself any more. */
  isGivenUp: boolean;
  /** May be reminded now: only the office, and once a day. */
  mayRemind: boolean;
}

export function waitingProject(
  project: { submitId: string; name: string; mayManage: boolean },
  requests: readonly StoredRequest[],
  today: string
): WaitingProject | null {
  const open = requests
    .filter(({ state }) => isOpen(state))
    .sort((a, b) => a.askedOn.localeCompare(b.askedOn));
  const toCheck = requests.filter(({ state }) => state === "answered").length;
  if (!open.length && !toCheck) return null;
  return {
    submitId: project.submitId,
    name: project.name,
    count: countRequests(requests),
    missing: open.map((request) => ({
      _id: request._id,
      title: request.title,
      kind: request.kind,
      to: request.to,
      dueDate: request.dueDate,
      isLate: isLate(request, today),
      days: daysBetween(request.askedOn, today),
    })),
    days: open.length ? daysBetween(open[0].askedOn, today) : 0,
    isLate: open.some((request) => isLate(request, today)),
    toCheck,
    isGivenUp: open.some(({ gaveUpOn }) => !!gaveUpOn),
    mayRemind:
      project.mayManage &&
      open.some(
        ({ remindedOn, askedOn }) => remindedOn !== today && askedOn < today
      ),
  };
}

/** What is over its deadline first, then what waits longest. */
export const byWaiting = (a: WaitingProject, b: WaitingProject): number =>
  Number(!a.missing.length) - Number(!b.missing.length) ||
  Number(!a.isLate) - Number(!b.isLate) ||
  b.days - a.days ||
  a.name.localeCompare(b.name, "de");
