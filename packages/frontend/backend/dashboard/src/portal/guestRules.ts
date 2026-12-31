/**
 * A company in a project of another one: words, states and checks. Pure, also
 * for the browser. „owner“ is the company whose project it is, „guest“ the
 * one that does the job.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
  readText,
} from "../platform/inputs";

export type AssignmentSide = "owner" | "guest";

export const ASSIGNMENT_STATES = [
  "offered",
  "accepted",
  "declined",
  "ended",
] as const;
export type AssignmentState = (typeof ASSIGNMENT_STATES)[number];

/** How far the people of the guest company get. Never more than writing. */
export const ASSIGNMENT_LEVELS = {
  work: {
    name: "Mitarbeiten",
    help: "Schreiben, Fotos hochladen, Aufgaben abhaken.",
    project: ["read", "write"],
    content: ["read", "messages", "documents"],
  },
  read: {
    name: "Nur ansehen",
    help: "Lesen, sonst nichts.",
    project: ["read"],
    content: ["read"],
  },
} as const;
export type AssignmentLevel = keyof typeof ASSIGNMENT_LEVELS;

export const QUALIFICATION_KINDS = {
  licence: "Befugnis",
  insurance: "Versicherung",
  course: "Kurs oder Schein",
} as const;
export type QualificationKind = keyof typeof QUALIFICATION_KINDS;
export const isQualificationKind = (
  value: unknown
): value is QualificationKind =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(QUALIFICATION_KINDS, value);

export const ASSIGNMENT_LIMITS = {
  scope: 300,
  note: 1_000,
  notes: 50,
  people: 50,
  contents: 100,
} as const;

/** What the office types to offer a job. */
export interface AssignmentInput {
  /** A company it worked with before; else the address counts. */
  guestCompanyId: string | null;
  emailAddress: string;
  scope: string;
  from: string;
  to: string;
  level: AssignmentLevel;
  stepIds: string[];
  vaultIds: string[];
  requirements: QualificationKind[];
  amountCents: number | null;
}
export type AssignmentErrors = Partial<Record<keyof AssignmentInput, string>>;

const idsIn = (value: unknown): string[] =>
  Array.from(
    new Set((Array.isArray(value) ? value : []).filter(isDocumentId))
  ).slice(0, ASSIGNMENT_LIMITS.contents);

/** The checked offer, or a German sentence for each field that is wrong. */
export function parseAssignment(
  body: unknown
): { value: AssignmentInput } | { errors: AssignmentErrors } {
  const input = isObject(body) ? body : {};
  const errors: AssignmentErrors = {};

  const guestCompanyId =
    typeof input.guestCompanyId === "string" &&
    /^[A-Za-z0-9]{1,64}$/.test(input.guestCompanyId)
      ? input.guestCompanyId
      : null;
  const emailAddress = normalizeEmailAddress(input.emailAddress);
  if (!guestCompanyId && !emailAddress) {
    errors.emailAddress = "Das ist keine richtige E-Mail-Adresse.";
  }

  const scope = readText(input.scope).replace(/\s+/g, " ");
  if (!scope) errors.scope = "Bitte in einem Satz sagen, worum es geht.";
  else if (scope.length > ASSIGNMENT_LIMITS.scope) {
    errors.scope = `Bitte höchstens ${ASSIGNMENT_LIMITS.scope} Zeichen.`;
  }

  const { from, to } = input;
  if (!isDayKey(from)) errors.from = "Bitte den ersten Tag wählen.";
  if (!isDayKey(to)) errors.to = "Bitte den letzten Tag wählen.";
  else if (isDayKey(from) && to < from) {
    errors.to = "Der letzte Tag liegt vor dem ersten.";
  }

  const level = readText(input.level);
  if (!Object.prototype.hasOwnProperty.call(ASSIGNMENT_LEVELS, level)) {
    errors.level = "Bitte eines davon wählen.";
  }

  const { amountCents = null } = input;
  if (
    amountCents !== null &&
    !(
      typeof amountCents === "number" &&
      Number.isSafeInteger(amountCents) &&
      amountCents >= 0
    )
  ) {
    errors.amountCents = "Bitte einen Betrag eintragen, zum Beispiel 1.200,00.";
  }

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      guestCompanyId,
      emailAddress: emailAddress ?? "",
      scope,
      from: from as string,
      to: to as string,
      level: level as AssignmentLevel,
      stepIds: idsIn(input.stepIds),
      vaultIds: idsIn(input.vaultIds),
      requirements: Array.from(
        new Set(
          (Array.isArray(input.requirements) ? input.requirements : []).filter(
            isQualificationKind
          )
        )
      ),
      amountCents: amountCents as number | null,
    },
  };
}

/** A question or an answer; a sentence if it is not one. */
export function parseNote(
  value: unknown
): { value: string } | { error: string } {
  const text = readText(value);
  if (!text) return { error: "Bitte etwas schreiben." };
  return text.length > ASSIGNMENT_LIMITS.note
    ? { error: `Bitte höchstens ${ASSIGNMENT_LIMITS.note} Zeichen.` }
    : { value: text };
}

/** Does the owner have to answer something? */
export const hasOpenQuestion = (
  state: AssignmentState,
  notes: readonly { side: AssignmentSide }[]
): boolean => state === "offered" && notes.at(-1)?.side === "guest";

/** The state in the words of one side. */
export function assignmentLabel(
  {
    state,
    notes,
  }: { state: AssignmentState; notes: readonly { side: AssignmentSide }[] },
  side: AssignmentSide
): {
  text: string;
  tone: "info" | "warning" | "success" | "neutral";
} {
  if (hasOpenQuestion(state, notes)) {
    return side === "owner"
      ? { text: "Rückfrage", tone: "warning" }
      : { text: "Rückfrage gestellt", tone: "info" };
  }
  switch (state) {
    case "offered":
      return side === "owner"
        ? { text: "Wartet auf Antwort", tone: "info" }
        : { text: "Auftrag angeboten", tone: "warning" };
    case "accepted":
      return { text: "Arbeitet mit", tone: "success" };
    case "declined":
      return { text: "Abgelehnt", tone: "neutral" };
    case "ended":
      return { text: "Beendet", tone: "neutral" };
  }
}

/** „01.02.2027 bis 05.02.2027“ */
export const periodText = ({
  from,
  to,
}: {
  from: string;
  to: string;
}): string =>
  from === to ? formatDay(from) : `${formatDay(from)} bis ${formatDay(to)}`;

/** Why something does not work, for the person who tried. */
export const GUEST_REFUSALS = {
  NOT_OPEN:
    "Dieses Angebot ist nicht mehr offen. Bitte laden Sie die Seite neu.",
  ENDED: "Der Auftrag ist beendet. Hier kann niemand mehr eingeteilt werden.",
  OWN_COMPANY:
    "Das ist Ihre eigene Firma. Leute aus der eigenen Firma laden Sie bei „Personen“ ein.",
  ALREADY_THERE:
    "Diese Firma arbeitet in dem Projekt schon mit oder hat das Angebot noch offen.",
  UNKNOWN_COMPANY:
    "Mit dieser Firma haben Sie noch nicht gearbeitet. Bitte die E-Mail-Adresse eintragen.",
  AWAITS_RELEASE:
    "Ihre Firma wird gerade noch freigegeben. Danach können Sie Aufträge annehmen.",
  OWNER_CLOSED: "Bei dieser Firma kann gerade nichts geändert werden.",
  NO_SETTLEMENTS:
    "Diese Firma nimmt hier gerade keine Rechnungen an. Bitte rufen Sie dort an.",
  INVOICE_CHANGED:
    "An dieser Rechnung hat sich inzwischen etwas geändert. Bitte laden Sie die Seite neu.",
  HAS_CUSTOMER: "Dieses Projekt gehört schon zu einer Firma.",
  TOO_MANY_NOTES:
    "Hier stehen schon sehr viele Nachrichten. Bitte rufen Sie einander an.",
} as const;
export type GuestRefusal = keyof typeof GUEST_REFUSALS;
