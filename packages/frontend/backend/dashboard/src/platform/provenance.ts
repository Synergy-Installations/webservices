/**
 * Where a number comes from: every number out of prices and calculations
 * carries its source, whether it is only an assumption, and its date. Pure.
 * The Mongoose schema for it is `provenanceSchema` in
 * db/utils/platformSchemas.ts.
 */

import {
  formatDay,
  isDayKey,
  isObject,
  readText,
  todayInVienna,
} from "./inputs";
import { ourWords, type Translate } from "../language/translate";

const MAX_SOURCE_LENGTH = 200;

export interface Provenance {
  /** „Preisliste Händler 2027“, „Telefonat“, … */
  source: string;
  /** Nobody confirmed it: must be visible wherever the number is shown. */
  assumed: boolean;
  /** Day the number is from, "YYYY-MM-DD". */
  asOf: string;
}

export interface Sourced<T> extends Provenance {
  value: T;
}

/** Source, assumption and date; German sentences for what is missing. */
export function parseProvenance(
  input: unknown,
  today: string = todayInVienna()
): { value: Provenance } | { error: string } {
  const raw = isObject(input) ? input : {};
  const source = readText(raw.source);
  if (!source) return { error: "Bitte eintragen, woher die Zahl kommt." };
  if (source.length > MAX_SOURCE_LENGTH) {
    return {
      error: `Die Quelle darf höchstens ${MAX_SOURCE_LENGTH} Zeichen haben.`,
    };
  }
  if (typeof raw.assumed !== "boolean") {
    return { error: "Bitte angeben, ob die Zahl nur eine Annahme ist." };
  }
  if (!isDayKey(raw.asOf)) {
    return { error: "Bitte den Tag eintragen, von dem die Zahl ist." };
  }
  if (raw.asOf > today) {
    return { error: "Der Stand darf nicht in der Zukunft liegen." };
  }
  return { value: { source, assumed: raw.assumed, asOf: raw.asOf } };
}

/** Is there a source, and does it say what it has to? */
export const hasProvenance = (value: unknown): value is Provenance =>
  // The date was in the past when it was stored; a clock that is a day off
  // must not hide a number.
  "value" in parseProvenance(value, "9999-12-31");

/** Throws if a number is used without its source. */
export function requireProvenance<T extends Provenance>(
  value: T | null | undefined,
  what: string
): T {
  if (!hasProvenance(value)) {
    throw new Error(`Number without a source: ${what}`);
  }
  return value;
}

/** „Preisliste 2027, Stand 03.01.2027 (Annahme)“ */
export const describeProvenance = ({ source, assumed, asOf }: Provenance) =>
  `${source}, Stand ${formatDay(asOf)}${assumed ? " (Annahme)" : ""}`;

/** Days since the number was noted, to point out old prices. */
export function ageInDays(
  { asOf }: Pick<Provenance, "asOf">,
  today: string = todayInVienna()
): number {
  const day = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;
  return Math.max(0, Math.round(day(today) - day(asOf)));
}

/** Where our own calculations say a price comes from. */
const OUR_SOURCES = [
  "Von Hand eingetragen",
  "von Hand",
  "Nach Aufwand geschätzt",
  "Angebot",
];

/** The source as shown: what somebody typed stays as it is. */
export const sourceWords = (source: string, t: Translate): string =>
  ourWords(source, OUR_SOURCES, t);
