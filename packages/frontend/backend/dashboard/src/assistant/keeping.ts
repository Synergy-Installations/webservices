/**
 * How long conversations with the assistant are kept. The company decides,
 * for those about a project and for all others, and an Anfrage may have a
 * rule of its own. Counted from the last message. Pure, for the server and
 * the browser.
 */
import { DAY_MS } from "../rateLimit/window";

/** "project": as long as the Anfrage is there. The longest comes first. */
export const KEEP_RULES = ["project", "7y", "3y", "1y", "30d"] as const;
export type KeepRule = (typeof KEEP_RULES)[number];
/** For conversations without a project. */
export type FreeKeepRule = Exclude<KeepRule, "project">;
export const FREE_KEEP_RULES = KEEP_RULES.filter(
  (rule): rule is FreeKeepRule => rule !== "project"
);

export interface AssistantKeeping {
  projects: KeepRule;
  others: FreeKeepRule;
}

/** Counts as long as nobody has chosen something else. */
export const STANDARD_KEEPING: AssistantKeeping = {
  projects: "project",
  others: "3y",
};

export const KEEP_NAMES: Record<KeepRule, string> = {
  project: "Solange das Projekt besteht",
  "7y": "7 Jahre",
  "3y": "3 Jahre",
  "1y": "1 Jahr",
  "30d": "30 Tage",
};

/** Stands at the conversation. */
export const KEPT_SENTENCES: Record<KeepRule, string> = {
  project: "Wird behalten, solange das Projekt besteht.",
  "7y": "Wird 7 Jahre nach der letzten Nachricht gelöscht.",
  "3y": "Wird 3 Jahre nach der letzten Nachricht gelöscht.",
  "1y": "Wird 1 Jahr nach der letzten Nachricht gelöscht.",
  "30d": "Wird 30 Tage nach der letzten Nachricht gelöscht.",
};

const YEAR_MS = 365.25 * DAY_MS;
const LENGTHS: Record<FreeKeepRule, number> = {
  "7y": 7 * YEAR_MS,
  "3y": 3 * YEAR_MS,
  "1y": YEAR_MS,
  "30d": 30 * DAY_MS,
};

/** Infinite for "project". */
const lengthOf = (rule: KeepRule): number =>
  rule === "project" ? Infinity : LENGTHS[rule];

export const isShorter = (next: KeepRule, before: KeepRule): boolean =>
  lengthOf(next) < lengthOf(before);

/** When Mongo may delete it; null: never by itself. */
export const expiresAtOf = (rule: KeepRule, lastAt: Date): Date | null =>
  rule === "project" ? null : new Date(lastAt.getTime() + LENGTHS[rule]);

/** Whose last message is older than that, goes with this rule; null: none. */
export const goesBefore = (rule: KeepRule, now: number): Date | null =>
  rule === "project" ? null : new Date(now - LENGTHS[rule]);

export const isKeepRule = (value: unknown): value is KeepRule =>
  KEEP_RULES.includes(value as KeepRule);

/** What is stored, with the standard for what is missing or unknown. */
export function readKeepingValue(value: unknown): AssistantKeeping {
  const stored = (value ?? {}) as Partial<Record<string, unknown>>;
  const { projects, others } = stored;
  return {
    projects: isKeepRule(projects) ? projects : STANDARD_KEEPING.projects,
    others:
      isKeepRule(others) && others !== "project"
        ? others
        : STANDARD_KEEPING.others,
  };
}

/** Answer of GET /api/dashboard/submits/[id]/assistant-keeping. */
export interface SubmitKeeping {
  /** Null: as in the company. */
  own: KeepRule | null;
  company: KeepRule;
}

/**
 * Answer with status 409 if something would be kept shorter: so many
 * conversations go at once. The same number comes back as `confirmed`.
 */
export interface KeepingQuestion {
  code: "CONFIRM_SHORTER";
  count: number;
}
