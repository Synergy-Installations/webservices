/**
 * Questions of a company to the operator, and „Was ist neu“ — pure: what can
 * be sent, and how it is shown. The database side is helpStore.ts and
 * newsStore.ts.
 */
import { isDayKey, isObject, readText } from "../platform/inputs";
import type { SupportGrant } from "./supportRules";

export const HELP_LIMITS = { text: 3_000, page: 200, problem: 200 } as const;

export const HELP_STATES = {
  open: "Offen",
  answered: "Beantwortet",
  closed: "Erledigt",
} as const;
export type HelpState = keyof typeof HELP_STATES;

/** Who wrote it: somebody of the company, or SYNERGIE. */
export type HelpSide = "company" | "operator";

export interface HelpEntry {
  side: HelpSide;
  /** Empty for the operator: SYNERGIE answers, not a person. */
  name: string;
  text: string;
  /** ISO */
  at: string;
}

export interface HelpRequestView {
  id: string;
  state: HelpState;
  /** ISO; of the last entry. */
  lastAt: string;
  entries: HelpEntry[];
  /** Asked by the person who looks at it. */
  isOwn: boolean;
}

/** The operator also sees where it comes from, never what is in there. */
export interface HelpInboxEntry extends HelpRequestView {
  company: { id: string; name: string };
  person: { name: string; emailAddress: string };
  /** „/dashboard/angebote“ */
  page: string;
  /** „500 PUT dashboard/submits/…/steps“ */
  problem: string;
  /** Lets the operator in right now. */
  support: SupportGrant | null;
}

export interface HelpInput {
  text: string;
  page: string;
  problem: string;
}

const NO_TEXT = "Bitte kurz schreiben, worum es geht.";

export function parseHelpText(
  body: unknown
): { text: string } | { error: string } {
  const text = readText(isObject(body) ? body.text : "");
  if (!text) return { error: NO_TEXT };
  if (text.length > HELP_LIMITS.text) {
    return { error: `Bitte höchstens ${HELP_LIMITS.text} Zeichen.` };
  }
  return { text };
}

/** Page and error come from the browser: only what they may look like. */
export function parseHelpRequest(
  body: unknown
): { value: HelpInput } | { error: string } {
  const parsed = parseHelpText(body);
  if ("error" in parsed) return parsed;
  const input = isObject(body) ? body : {};
  const page = readText(input.page);
  const problem = readText(input.problem);
  return {
    value: {
      text: parsed.text,
      page:
        /^\/dashboard[A-Za-z0-9/_-]*$/.test(page) &&
        page.length <= HELP_LIMITS.page
          ? page
          : "",
      problem: /^[A-Z0-9_]+( [A-Z0-9_]+)*( [A-Za-z…/-]+)?$/.test(problem)
        ? problem.slice(0, HELP_LIMITS.problem)
        : "",
    },
  };
}

// --- „Was ist neu“ --------------------------------------------------------

export const NEWS_LIMITS = { title: 100, text: 2_000 } as const;

export interface NewsView {
  id: string;
  title: string;
  text: string;
  /** „YYYY-MM-DD“ */
  day: string;
  isPublished: boolean;
}

export type NewsInput = Omit<NewsView, "id">;

export function parseNews(
  body: unknown
):
  | { value: NewsInput }
  | { errors: Partial<Record<"title" | "text" | "day", string>> } {
  const input = isObject(body) ? body : {};
  const value = {
    title: readText(input.title),
    text: readText(input.text),
    day: readText(input.day),
    isPublished: input.isPublished === true,
  };
  const errors: Partial<Record<"title" | "text" | "day", string>> = {};
  if (!value.title) errors.title = "Bitte eine Überschrift schreiben.";
  if (value.title.length > NEWS_LIMITS.title) {
    errors.title = `Bitte höchstens ${NEWS_LIMITS.title} Zeichen.`;
  }
  if (!value.text) errors.text = "Bitte schreiben, was neu ist.";
  if (value.text.length > NEWS_LIMITS.text) {
    errors.text = `Bitte höchstens ${NEWS_LIMITS.text} Zeichen.`;
  }
  if (!isDayKey(value.day)) errors.day = "Bitte einen Tag wählen.";
  return Object.keys(errors).length ? { errors } : { value };
}
