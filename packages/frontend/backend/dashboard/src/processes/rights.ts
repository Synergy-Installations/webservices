/**
 * What the assistant may do in an „Ablauf“, and what nobody can let it do.
 * Pure. The server asks `judge` for every single thing Claude wants to do;
 * what stands in an instruction, a message or a file changes nothing here.
 */
import { asWritten, type Translate } from "../language/translate";

/** Ticked by the administrator at the block. */
export const PROCESS_RIGHTS = {
  tasks: "Aufgaben anlegen",
  requests: "Fehlendes anfordern",
  files: "Dateien einsortieren",
  fields: "Felder ausfüllen",
  messages: "Vorbereitete Nachrichten senden",
  summary: "Zusammenfassung schreiben",
} as const;
export type ProcessRight = keyof typeof PROCESS_RIGHTS;
export const PROCESS_RIGHT_KEYS = Object.keys(PROCESS_RIGHTS) as ProcessRight[];

export const PROCESS_RIGHT_HELP: Record<ProcessRight, string> = {
  tasks: "Im Projekt, für das Büro oder jemanden, der dabei ist.",
  requests: "Nur was Ihre Leistungen verlangen und noch fehlt.",
  files: "Nur in Ordner, die nicht mehr Leute sehen als vorher.",
  fields: "Nur Felder, die noch leer sind.",
  messages:
    "Nur die Texte, die Sie unten schreiben, und nur an Beteiligte dieses Projekts.",
  summary: "Sie steht im Protokoll des Ablaufs und ist nur für das Büro.",
};

/** Everything Claude can want. Each one belongs to a right or to none. */
export const ACT_KINDS = {
  /** A task for the office or somebody who takes part. */
  task: "tasks",
  /** Something a service of the project needs. */
  missing: "requests",
  /** An own field of the project. */
  field: "fields",
  /** Files into other folders of the same project. */
  files: "files",
  /** One of the texts the administrator has written. */
  message: "messages",
  summary: "summary",
  // No right covers these: the office always decides.
  /** Something else from the customer or the team. */
  ask: null,
  /** A text Claude has written itself. */
  write: null,
  nextStep: null,
  offerDraft: null,
} as const satisfies Record<string, ProcessRight | null>;
export type ActKind = keyof typeof ACT_KINDS;

export const isActKind = (value: unknown): value is ActKind =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(ACT_KINDS, value);

/** Why something stays with the office although the right is ticked. */
export const TOO_FAR = {
  overwrites: "Das Feld ist schon ausgefüllt.",
  showsMore: "Dort sehen es mehr Leute als jetzt.",
} as const;
export type TooFar = keyof typeof TOO_FAR;

export type Verdict =
  /** It happens right away. */
  | "do"
  /** A card for the office. */
  | "card"
  /** Not in an „Ablauf“, whoever asks for it. */
  | "never";

/**
 * `kind` is whatever came: releasing, deleting, rights, money, bank details
 * and signing have no kind, so they are „never“, and a card for them cannot
 * be made either.
 */
export function judge(
  kind: string,
  allowed: readonly string[],
  tooFar: TooFar | null = null
): Verdict {
  if (!isActKind(kind)) return "never";
  const right = ACT_KINDS[kind];
  if (right === null || tooFar || !allowed.includes(right)) return "card";
  return "do";
}

/** Nothing of these may ever get a kind; the tests try them all. */
export const FORBIDDEN = {
  release: "Etwas freigeben",
  delete: "Etwas löschen",
  rights: "Rechte oder Zugang ändern",
  money: "Geld, Preise und Zahlungen",
  bank: "Bankdaten",
  sign: "Unterschreiben oder annehmen",
} as const;

export const rightWords = (
  rights: readonly ProcessRight[],
  t: Translate = asWritten
): string => rights.map((right) => t(PROCESS_RIGHTS[right])).join(", ");
