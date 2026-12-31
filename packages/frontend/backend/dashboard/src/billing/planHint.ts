/**
 * Where a company changes its plan, at the end of a sentence that refuses
 * something. The shops of Apple and Google allow no such hint in an app: there
 * the sentence ends before it. Pure, also for the browser.
 */
import { isObject } from "../platform/inputs";

export const PLAN_HINT = "Ändern können Sie das unter „Einstellungen“ → „Abo“.";
/** For whoever may be no administrator. */
export const PLAN_HINT_FOR_OTHERS =
  "Ändern kann das ein Administrator unter „Einstellungen“ → „Abo“.";

/** As the server says them on the English pages (language/en). */
export const ENGLISH_PLAN_HINTS = [
  "You can change this under “Settings” → “Subscription”.",
  "An administrator can change this under “Settings” → “Subscription”.",
] as const;

/** The apps set this before the page loads (apps/app). */
export const runsInApp = (): boolean =>
  typeof window !== "undefined" && "__SYNERGIE_APP__" in window;

export const withoutPlanHint = (text: string): string =>
  [PLAN_HINT, PLAN_HINT_FOR_OTHERS, ...ENGLISH_PLAN_HINTS]
    .reduce((rest, hint) => rest.replace(hint, ""), text)
    .trim();

/** The answer of a route as this device may show it. */
export function asShownHere<T>(answer: T): T {
  if (!runsInApp() || !isObject(answer)) return answer;
  return Object.fromEntries(
    Object.entries(answer).map(([key, value]) => [
      key,
      typeof value === "string"
        ? withoutPlanHint(value)
        : key === "fields"
          ? asShownHere(value)
          : value,
    ])
  ) as T;
}
