/**
 * A proposal is a card the person confirms or discards. Title and lines are
 * written by our code from checked data, never by Claude. Pure, for the
 * server and the browser.
 */
import { isObject } from "../platform/inputs";
import type { DiagramRow } from "../processes/diagram";
import {
  isAllowedAction,
  type ProposalAction,
  weightOf,
} from "./proposalRoutes";

/** A line the person may change before confirming. */
export interface LineEdit {
  /**
   * Where the value goes in the body: "message", "asset.name",
   * "files.0.name". For a choice whose options have calls of their own just a
   * name.
   */
  field: string;
  /**
   * Where it goes instead if the body has no such place, because another call
   * was chosen on the card. The first place that is there counts.
   */
  orField?: string[];
  type: "text" | "longText" | "choice";
  /** Characters; 300 for a text and 10.000 for a long one if missing. */
  maxLength?: number;
  /** Only for "choice". */
  options?: ProposalOption[];
}

export interface ProposalOption {
  value: string;
  label: string;
  /**
   * If choosing this means another call: „Dokumente“ or „Schritt“ for a file.
   * It replaces the whole action; other changes are entered afterwards.
   */
  action?: ProposalAction;
}

export interface ProposalLine {
  label: string;
  /** For a choice the `value` of the option. */
  value: string;
  edit?: LineEdit;
}

/** What a card with a weight (proposalWeight.ts) means, a sentence for each. */
export interface ProposalMeaning {
  /** „Die Rechnung bekommt ihre Nummer und ist damit fertig.“ */
  what: string;
  /** Whom it concerns: „Der Kunde bekommt noch nichts.“ */
  who: string;
  /** „Rückgängig geht das nur mit einer Stornorechnung.“ */
  undo: string;
}

/** What a tool of kind "propose" returns. */
export interface ProposalDraft {
  /** „Termin reservieren“ */
  title: string;
  lines: ProposalLine[];
  /** An „Ablauf“ from top to bottom, below the lines. */
  diagram?: DiagramRow[];
  action: ProposalAction;
  /** Only with a weight, and then always. */
  meaning?: ProposalMeaning;
  /** On the button instead of „Ausführen“: „Freigeben“, „Löschen“. */
  verb?: string;
  /** Asks once more, also where the call alone would not: it takes away. */
  twice?: true;
}

/**
 * - open: waits for the person;
 * - running: the browser is calling the route;
 * - done, failed: what came of it;
 * - rejected: „Verwerfen“;
 * - practised: confirmed in the sample project, where it changes nothing;
 * - old: nobody had decided when the conversation was put aside. It stays
 *   that way, also if the conversation goes on one day.
 */
export type ProposalState =
  | "open"
  | "running"
  | "done"
  | "failed"
  | "rejected"
  | "practised"
  | "old";

export interface AssistantProposal extends ProposalDraft {
  /** "v1", "v2" … within a conversation. */
  id: string;
  state: ProposalState;
  /** Why it failed, for the person. */
  reason?: string;
}

/** What the browser sends to say what became of a card. */
export interface ProposalDecision {
  id: string;
  to: Exclude<ProposalState, "open" | "old" | "practised">;
  /** Changed lines by `field`, only with "running". */
  values?: Record<string, string>;
  /** Only with "running": the second click, where a card asks for one. */
  confirmed?: boolean;
  /** Only with "failed". */
  reason?: string;
}

/** Which state may follow which. */
const NEXT: Record<ProposalState, readonly ProposalState[]> = {
  open: ["running", "rejected"],
  running: ["done", "failed"],
  failed: ["running", "rejected"],
  done: [],
  rejected: [],
  practised: [],
  old: [],
};

/** The states a card may have for this decision. */
export const statesBefore = (to: ProposalState): ProposalState[] =>
  (Object.keys(NEXT) as ProposalState[]).filter((state) =>
    NEXT[state].includes(to)
  );

/** Can the person still do something with it? */
export const isUndecided = ({ state }: Pick<AssistantProposal, "state">) =>
  state === "open" || state === "failed";

export const MAX_REASON = 300;

/** Sent along with the call of a card, so the route knows where it is from. */
export const PROPOSAL_HEADER = "X-Assistant-Proposal";

/** Checks the body of the route that stores decisions. */
export function readDecision(body: unknown): ProposalDecision | null {
  if (!isObject(body) || typeof body.id !== "string") return null;
  const to = body.to as ProposalDecision["to"];
  if (!["running", "done", "failed", "rejected"].includes(to)) return null;
  const values: Record<string, string> = {};
  if (to === "running" && isObject(body.values)) {
    Object.entries(body.values).forEach(([field, value]) => {
      if (typeof value === "string") values[field] = value;
    });
  }
  return {
    id: body.id.slice(0, 20),
    to,
    ...(Object.keys(values).length ? { values } : {}),
    ...(to === "running" && body.confirmed === true ? { confirmed: true } : {}),
    ...(to === "failed" && typeof body.reason === "string"
      ? { reason: body.reason.slice(0, MAX_REASON) }
      : {}),
  };
}

/** Does the card stand for itself, out of „Alle ausführen“? */
export const isWeighty = ({
  action,
  twice,
}: Pick<ProposalDraft, "action" | "twice">): boolean =>
  !!twice || weightOf(action) !== null;

/** Deleting and rights: the card asks once more. */
export const asksTwice = ({
  action,
  twice,
}: Pick<ProposalDraft, "action" | "twice">): boolean =>
  !!twice || weightOf(action) === "two";

/**
 * All calls a card can lead to are on the list and weigh the same, and what
 * weighs something is explained.
 */
export function isAllowedDraft({
  action,
  lines,
  meaning,
  twice,
}: ProposalDraft): boolean {
  if (!isAllowedAction(action)) return false;
  const weight = weightOf(action);
  if (
    (weight || twice) &&
    !(meaning?.what.trim() && meaning.who.trim() && meaning.undo.trim())
  ) {
    return false;
  }
  return lines.every(({ edit }) =>
    (edit?.options ?? []).every(
      (option) =>
        !option.action ||
        (isAllowedAction(option.action) && weightOf(option.action) === weight)
    )
  );
}

/** Puts a value into a copy of the body; false if there is no such place. */
function withField(
  target: unknown,
  path: string[],
  value: string
): Record<string, unknown> | unknown[] | null {
  const [name, ...rest] = path;
  if (Array.isArray(target)) {
    // Only an entry that is there.
    const index = /^\d{1,3}$/.test(name ?? "") ? Number(name) : target.length;
    if (index >= target.length || !rest.length) return null;
    const inner = withField(target[index], rest, value);
    return (
      inner && target.map((entry, place) => (place === index ? inner : entry))
    );
  }
  if (!isObject(target) || !name || name === "__proto__") return null;
  if (!rest.length) return { ...target, [name]: value };
  const inner = Object.prototype.hasOwnProperty.call(target, name)
    ? withField(target[name], rest, value)
    : null;
  return inner && { ...target, [name]: inner };
}

/**
 * The card as the person has changed it: the lines show what they typed, and
 * so does the call. A sentence if a value does not fit.
 */
export function applyEdits(
  draft: ProposalDraft,
  values: Record<string, string> = {}
): Pick<ProposalDraft, "lines" | "action"> | { error: string } {
  let error = "";
  const has = (edit?: LineEdit): edit is LineEdit =>
    !!edit && Object.prototype.hasOwnProperty.call(values, edit.field);
  let action = draft.action;

  const lines = draft.lines.map((line) => {
    const { edit, label } = line;
    if (!has(edit)) return line;
    const value = values[edit.field].trim();
    if (!value) error ||= `Bitte „${label}“ ausfüllen.`;
    if (edit.type === "choice") {
      const option = edit.options?.find((entry) => entry.value === value);
      if (!option) error ||= `Bitte bei „${label}“ etwas aus der Liste wählen.`;
      if (option?.action) action = option.action;
      return { ...line, value };
    }
    const max = edit.maxLength ?? (edit.type === "text" ? 300 : 10_000);
    if (value.length > max) {
      error ||= `Bitte bei „${label}“ höchstens ${max} Zeichen.`;
    }
    return { ...line, value };
  });
  if (error) return { error };

  // Every editable value again, also the unchanged ones: a chosen action
  // replaces the call, and what stands on the card has to be in it.
  lines.forEach(({ edit, value }) => {
    if (!edit) return;
    if (edit.options?.some((option) => option.action)) return;
    for (const field of [edit.field, ...(edit.orField ?? [])]) {
      const body = withField(action.body, field.split("."), value);
      if (!body) continue;
      action = { ...action, body: body as ProposalAction["body"] };
      break;
    }
  });
  return isAllowedAction(action)
    ? { lines, action }
    : { error: "Das lässt sich hier nicht ausführen." };
}

/** What stands behind the label: for a choice the name of the option. */
export const shownValue = ({ value, edit }: ProposalLine): string =>
  edit?.options?.find((option) => option.value === value)?.label ?? value;
