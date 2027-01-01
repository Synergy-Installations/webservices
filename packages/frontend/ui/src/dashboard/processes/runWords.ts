import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  RUN_STATES,
  type RunState,
} from "@com.synergy/frontend-backend-dashboard/processes/run";
import type { ProcessRunView } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import { asWritten } from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { StatusTone } from "../shared/page/StatusBadge";

/** How a run of an „Ablauf“ reads. Pure. */

export const RUN_TONES: Record<RunState, StatusTone> = {
  queued: "neutral",
  running: "info",
  waiting: "info",
  stuck: "warning",
  paused: "neutral",
  done: "success",
  ended: "neutral",
  stopped: "neutral",
  held: "warning",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (at: string) => todayInVienna(new Date(at));
/** Nights between, not hours. */
export const daysSince = (at: string, now: Date = new Date()): number =>
  Math.max(
    0,
    Math.round(
      (Date.parse(todayInVienna(now)) - Date.parse(dayOf(at))) / DAY_MS
    )
  );

export const sinceWords = (
  at: string,
  now: Date = new Date(),
  t: Translate = asWritten
): string => {
  const days = daysSince(at, now);
  return t(
    days === 1 ? "seit 1 Tag" : days ? `seit ${days} Tagen` : "seit heute"
  );
};

/** What the run needs a person for. */
export const needsSomebody = ({
  state,
  current,
}: Pick<ProcessRunView, "state" | "current">): boolean =>
  state === "stuck" ||
  (state === "waiting" &&
    (current?.waitsFor === "approval" || current?.waitsFor === "cards"));

/** Where it stands, in one sentence, with what it waits for since when. */
export function runSentence(
  run: Pick<ProcessRunView, "state" | "current" | "note" | "endedAt">,
  now: Date = new Date(),
  t: Translate = asWritten
): string {
  const { state, current, note, endedAt } = run;
  if (!current) {
    const words = note ? t(note) : t(RUN_STATES[state]);
    return endedAt ? `${words} · ${formatDay(dayOf(endedAt))}` : words;
  }
  if (state === "stuck") return note ? t(note) : t(RUN_STATES.stuck);
  if (state === "paused") return t(`Angehalten bei: ${current.words}`);
  if (state === "waiting") {
    if (current.waitsFor === "approval") return current.question;
    if (current.waitsFor === "cards") {
      return t("Der Assistent hat Vorschläge. Bitte entscheiden.");
    }
    if (current.waitsFor === "work") return t("Geht gleich weiter …");
    const since = current.since ? sinceWords(current.since, now, t) : "";
    return [current.words, since].filter(Boolean).join(", ");
  }
  return state === "queued" ? t(RUN_STATES.queued) : current.words;
}
