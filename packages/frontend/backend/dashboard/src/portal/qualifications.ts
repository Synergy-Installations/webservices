/**
 * Licence, insurance and courses of a company: when they run out and what a
 * job asks for. Pure, also for the browser.
 */
import { formatDay, isDayKey, isObject, readText } from "../platform/inputs";
import { nextDay } from "./availability";
import {
  isQualificationKind,
  QUALIFICATION_KINDS,
  type QualificationKind,
} from "./guestRules";

export const QUALIFICATION_LIMITS = {
  count: 50,
  name: 120,
  /** Of a proof. */
  bytes: 3_000_000,
} as const;

export interface QualificationInput {
  kind: QualificationKind;
  /** „Haftpflicht“, „Arbeiten am Dach“ */
  name: string;
  /** Null: does not run out. */
  validUntil: string | null;
}
export type QualificationErrors = Partial<
  Record<keyof QualificationInput | "file", string>
>;

export interface QualificationView extends QualificationInput {
  id: string;
  /** Name of the proof, if there is one. */
  fileName: string | null;
}

export function parseQualification(
  body: unknown
): { value: QualificationInput } | { errors: QualificationErrors } {
  const input = isObject(body) ? body : {};
  const errors: QualificationErrors = {};
  if (!isQualificationKind(input.kind)) {
    errors.kind = "Bitte eines davon wählen.";
  }
  const name = readText(input.name).replace(/\s+/g, " ");
  if (!name) errors.name = "Bitte einen Namen eintragen.";
  else if (name.length > QUALIFICATION_LIMITS.name) {
    errors.name = `Bitte höchstens ${QUALIFICATION_LIMITS.name} Zeichen.`;
  }
  const until = input.validUntil || null;
  if (until !== null && !isDayKey(until)) {
    errors.validUntil = "Bitte einen richtigen Tag wählen.";
  }
  return Object.keys(errors).length
    ? { errors }
    : {
        value: {
          kind: input.kind as QualificationKind,
          name,
          validUntil: until as string | null,
        },
      };
}

export const VALIDITY = {
  ok: { text: "gültig", tone: "success" },
  soon: { text: "läuft bald ab", tone: "warning" },
  expired: { text: "abgelaufen", tone: "warning" },
  missing: { text: "fehlt", tone: "warning" },
} as const;
export type Validity = keyof typeof VALIDITY;

export function validityOf(
  { validUntil }: Pick<QualificationInput, "validUntil">,
  today: string,
  /** From when on it counts as „bald“. */
  soonDays: number
): Exclude<Validity, "missing"> {
  if (!validUntil) return "ok";
  if (validUntil < today) return "expired";
  return validUntil <= nextDay(today, soonDays) ? "soon" : "ok";
}

const BEST_FIRST = ["ok", "soon", "expired"] as const;

/** The best one the company has of this kind. */
export function validityOfKind(
  list: readonly Pick<QualificationInput, "kind" | "validUntil">[],
  kind: QualificationKind,
  today: string,
  soonDays: number
): Validity {
  const found = new Set(
    list
      .filter((entry) => entry.kind === kind)
      .map((entry) => validityOf(entry, today, soonDays))
  );
  return BEST_FIRST.find((state) => found.has(state)) ?? "missing";
}

/** What is asked for and not valid today, as a sentence; null if all is. */
export function missingSentence(
  required: readonly QualificationKind[],
  list: readonly Pick<QualificationInput, "kind" | "validUntil">[],
  today: string
): string | null {
  const missing = required.filter((kind) => {
    const state = validityOfKind(list, kind, today, 0);
    return state === "missing" || state === "expired";
  });
  return missing.length
    ? `Für diesen Auftrag fehlt noch: ${missing
        .map((kind) => QUALIFICATION_KINDS[kind])
        .join(
          ", "
        )}. Eintragen können Sie es bei „Einstellungen“ unter „Verfügbarkeit“.`
    : null;
}

/** Which ones to write about today: once for each date. */
export const toRemind = <
  T extends { validUntil: string | null; remindedFor?: string | null },
>(
  list: readonly T[],
  today: string,
  daysBefore: number
): T[] =>
  list.filter(
    ({ validUntil, remindedFor }) =>
      !!validUntil &&
      remindedFor !== validUntil &&
      validUntil <= nextDay(today, daysBefore)
  );

export const untilText = (validUntil: string | null): string =>
  validUntil ? `gültig bis ${formatDay(validUntil)}` : "läuft nicht ab";
