/**
 * „Anforderungen“: what is still needed for a project, from whom and until
 * when. A photo, a document, an answer or a day out of a few. Pure, for the
 * server and the browser.
 */
import { addDays } from "../orders/stepDue";
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
  readTypedNumber,
  readText,
} from "../platform/inputs";
import type { Language } from "../portal/personal";
import { normalizeLabel } from "../templates/normalizeLabel";

export const REQUEST_LIMITS = {
  /** Asked for in one go. */
  atOnce: 20,
  perProject: 200,
  title: 150,
  hint: 500,
  options: 10,
  option: 100,
  unit: 20,
  days: 6,
  files: 10,
  text: 2000,
  reason: 500,
  history: 100,
  /** Longest side of the copy of a photo that is looked at: cheap enough. */
  checkSide: 1024,
} as const;

export const REQUEST_KINDS = {
  photo: "Foto",
  document: "Dokument",
  text: "Antwort als Text",
  number: "Zahl",
  choice: "Auswahl",
  date: "Termin aussuchen",
} as const;
export type RequestKind = keyof typeof REQUEST_KINDS;

export const REQUEST_TO = {
  customer: "Kunde",
  crew: "Montageteam",
  person: "Eine beteiligte Person",
} as const;
export type RequestTo = keyof typeof REQUEST_TO;

export const REQUEST_ORIGINS = {
  office: "Büro",
  service: "Leistung",
  rule: "Regel",
  process: "Ablauf",
  assistant: "Assistent",
} as const;
export type RequestOrigin = keyof typeof REQUEST_ORIGINS;

export const REQUEST_STATES = {
  open: "Offen",
  answered: "Ist da",
  accepted: "Angenommen",
  again: "Nochmal nötig",
  withdrawn: "Zurückgezogen",
} as const;
export type RequestState = keyof typeof REQUEST_STATES;

/** Somebody still has to do something. */
export const isOpen = (state: RequestState): boolean =>
  state === "open" || state === "again";
/** It may still be replaced: nobody has accepted it. */
export const mayAnswer = (state: RequestState): boolean =>
  isOpen(state) || state === "answered";
export const isThere = (state: RequestState): boolean =>
  state === "answered" || state === "accepted";

export const takesFiles = (kind: RequestKind): boolean =>
  kind === "photo" || kind === "document";

/** What a look at a photo said, by the program or by Claude. */
export interface PhotoHint {
  isFine: boolean;
  text: string;
}

export interface RequestFile {
  name: string;
  filePath: string;
  size?: number;
  type?: string;
  createdAt?: Date;
  hint?: PhotoHint | null;
}

/** Already stored, but not handed over yet. Only who sent it sees it. */
export interface DraftFile extends RequestFile {
  byUserId: string;
}

export interface RequestAnswer {
  /** Text, number with a point, option or day. */
  text: string;
  files: RequestFile[];
  at: Date;
  byUserId: string;
}

export const REQUEST_STEPS = {
  created: "Angefordert",
  answered: "Abgegeben",
  replaced: "Neu abgegeben",
  accepted: "Angenommen",
  again: "Nochmal angefordert",
  withdrawn: "Zurückgezogen",
  reminded: "Erinnert",
} as const;
export type RequestStep = keyof typeof REQUEST_STEPS;

export interface RequestEntry {
  what: RequestStep;
  at: Date;
  /** Null: a rule or the clock. */
  byUserId: string | null;
  /** Answer or reason as it was then. */
  text: string;
  files: number;
}

/** What somebody asks for. */
export interface RequestInput {
  kind: RequestKind;
  title: string;
  hint: string;
  /** Example picture of a service (services/picture.ts); "" = none. */
  picture: string;
  /** With `choice`. */
  options: string[];
  /** With `number`. */
  unit: string;
  /** With `date`: the days to choose from. */
  days: string[];
  /** With `date`: the day is for the Montage and is reserved. */
  reserves: boolean;
  dueDate: string | null;
  isRequired: boolean;
  to: RequestTo;
  toUserId: string | null;
  /** Folder for the files; null: one of its own. */
  vaultId: string | null;
  origin: RequestOrigin;
  /** Which requirement of a service, which rule. */
  originKey: string;
  /** Sent twice, it is one request. */
  clientId: string;
}

export interface StoredRequest extends RequestInput {
  _id: string;
  submitId: string;
  state: RequestState;
  /** Why it is needed again. The recipient reads it. */
  reason: string;
  answer: RequestAnswer | null;
  drafts: DraftFile[];
  history: RequestEntry[];
  createdByUserId: string | null;
  createdAt: Date;
  /** Day it was asked for, or asked for again. */
  askedOn: string;
  reminders: number;
  remindedOn: string | null;
  /** The office was told that nobody answers. */
  gaveUpOn: string | null;
  /** The deadline this was reported for. */
  overdueFor: string | null;
  revision: number;
}

// --- What somebody asks for ----------------------------------------------

const line = (value: unknown, max: number): string =>
  readText(value).replace(/\s+/g, " ").slice(0, max);
const isKeyOf = <T extends object>(object: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);
const PICTURE = /^[a-f0-9]{24}$/;
const CLIENT_ID = /^[\w-]{1,64}$/;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const unique = <T>(values: readonly T[]): T[] => Array.from(new Set(values));

/** As it came; what makes no sense gets the standard. */
export function readRequest(value: unknown): RequestInput {
  const input = isObject(value) ? value : {};
  const kind = isKeyOf(REQUEST_KINDS, input.kind) ? input.kind : "photo";
  const to = isKeyOf(REQUEST_TO, input.to) ? input.to : "customer";
  return {
    kind,
    title: line(input.title, REQUEST_LIMITS.title),
    hint: readText(input.hint).slice(0, REQUEST_LIMITS.hint),
    picture:
      typeof input.picture === "string" && PICTURE.test(input.picture)
        ? input.picture
        : "",
    options:
      kind === "choice"
        ? unique(
            list(input.options)
              .map((option) => line(option, REQUEST_LIMITS.option))
              .filter(Boolean)
          ).slice(0, REQUEST_LIMITS.options)
        : [],
    unit: kind === "number" ? line(input.unit, REQUEST_LIMITS.unit) : "",
    days:
      kind === "date"
        ? unique(list(input.days).filter(isDayKey))
            .sort()
            .slice(0, REQUEST_LIMITS.days)
        : [],
    reserves: kind === "date" && to === "customer" && input.reserves === true,
    dueDate: isDayKey(input.dueDate) ? input.dueDate : null,
    isRequired: input.isRequired !== false,
    to,
    toUserId:
      to === "person" && isDocumentId(input.toUserId)
        ? input.toUserId.toLowerCase()
        : null,
    vaultId:
      takesFiles(kind) && isDocumentId(input.vaultId)
        ? input.vaultId.toLowerCase()
        : null,
    origin: isKeyOf(REQUEST_ORIGINS, input.origin) ? input.origin : "office",
    originKey: line(input.originKey, 120),
    clientId:
      typeof input.clientId === "string" && CLIENT_ID.test(input.clientId)
        ? input.clientId
        : "",
  };
}

/** What is missing, in one sentence; null: it can go out. */
export function requestProblem(
  request: RequestInput,
  today: string
): string | null {
  if (!request.title) return "Bitte schreiben, was gebraucht wird.";
  if (request.to === "person" && !request.toUserId) {
    return "Bitte eine Person wählen.";
  }
  if (request.kind === "choice" && request.options.length < 2) {
    return "Bitte mindestens zwei Antworten zur Auswahl eintragen.";
  }
  if (request.kind === "date") {
    if (!request.days.length) return "Bitte mindestens einen Tag vorschlagen.";
    if (request.days[0] < today) {
      return "Ein vorgeschlagener Tag ist schon vorbei.";
    }
  }
  return request.dueDate && request.dueDate < today
    ? "Die Frist ist schon vorbei."
    : null;
}

/** Several at once: all of them fit, or none goes out. */
export function parseRequests(
  value: unknown,
  today: string
): { value: RequestInput[] } | { error: string } {
  const entries = list(value);
  if (!entries.length) return { error: "Bitte mindestens eine Sache wählen." };
  if (entries.length > REQUEST_LIMITS.atOnce) {
    return {
      error: `Bitte höchstens ${REQUEST_LIMITS.atOnce} Sachen auf einmal anfordern.`,
    };
  }
  const requests = entries.map(readRequest);
  const problem = requests
    .map((request) => requestProblem(request, today))
    .find(Boolean);
  return problem ? { error: problem } : { value: requests };
}

// --- The answer ----------------------------------------------------------

/** Number as it is kept: „63,5“ becomes "63.5". */
const plainNumber = (value: unknown, language: Language): string | null => {
  const number = readTypedNumber(value, language);
  return number === null ? null : String(number);
};

/**
 * What somebody hands over, checked against what was asked. `known` are the
 * files they may hand over: what they have uploaded for it, and what the
 * last answer held.
 */
export function parseAnswer(
  request: Pick<StoredRequest, "kind" | "options" | "days">,
  body: unknown,
  known: readonly RequestFile[],
  today: string,
  /** How the person writes numbers. */
  language: Language = "de"
): { value: Pick<RequestAnswer, "text" | "files"> } | { error: string } {
  const input = isObject(body) ? body : {};
  if (takesFiles(request.kind)) {
    const files = unique(list(input.files)).flatMap(
      (path) => known.find(({ filePath }) => filePath === path) ?? []
    );
    if (!files.length) {
      return {
        error:
          request.kind === "photo"
            ? "Bitte zuerst ein Foto hinzufügen."
            : "Bitte zuerst eine Datei hinzufügen.",
      };
    }
    if (files.length > REQUEST_LIMITS.files) {
      return { error: `Bitte höchstens ${REQUEST_LIMITS.files} Dateien.` };
    }
    return {
      value: {
        text: readText(input.text).slice(0, REQUEST_LIMITS.text),
        files,
      },
    };
  }
  const answer = (text: string) => ({ value: { text, files: [] } });
  switch (request.kind) {
    case "number": {
      const number = plainNumber(input.text, language);
      return number === null
        ? { error: "Bitte eine Zahl eintragen." }
        : answer(number);
    }
    case "choice":
      return request.options.includes(input.text as string)
        ? answer(input.text as string)
        : { error: "Bitte eine Antwort auswählen." };
    case "date":
      if (!request.days.includes(input.text as string)) {
        return { error: "Bitte einen der Tage auswählen." };
      }
      return (input.text as string) < today
        ? { error: "Dieser Tag ist schon vorbei. Bitte einen anderen wählen." }
        : answer(input.text as string);
    default: {
      const text = readText(input.text).slice(0, REQUEST_LIMITS.text);
      return text ? answer(text) : { error: "Bitte eine Antwort eintragen." };
    }
  }
}

/** Was the same thing handed over already? Then a second click changes nothing. */
export const isSameAnswer = (
  answer: Pick<RequestAnswer, "text" | "files"> | null,
  next: Pick<RequestAnswer, "text" | "files">
): boolean =>
  !!answer &&
  answer.text === next.text &&
  answer.files.length === next.files.length &&
  answer.files.every(({ filePath }) =>
    next.files.some((file) => file.filePath === filePath)
  );

/** The answer as people read it: „63,5 A“, „12.01.2027“. */
export function answerWords(
  { kind, unit }: Pick<RequestInput, "kind" | "unit">,
  text: string
): string {
  if (kind === "number") {
    return `${text.replace(".", ",")} ${unit}`.trim();
  }
  return kind === "date" && isDayKey(text) ? formatDay(text) : text;
}

// --- How far it is -------------------------------------------------------

/**
 * Asked for, or asked for again, since the project was closed: a photo of a
 * broken panel is waited for, what was left over from the work is not.
 */
export const isSinceClosing = (
  { history }: Pick<StoredRequest, "history">,
  closedAt: Date | null | undefined
): boolean =>
  !closedAt ||
  history.some(
    ({ what, at }) =>
      (what === "created" || what === "again") &&
      new Date(at) > new Date(closedAt)
  );

/** „3 von 5 da“ */
export interface RequestCount {
  all: number;
  there: number;
}

export function countRequests(
  requests: readonly Pick<StoredRequest, "state">[]
): RequestCount {
  const live = requests.filter(({ state }) => state !== "withdrawn");
  return {
    all: live.length,
    there: live.filter(({ state }) => isThere(state)).length,
  };
}

/** Nobody has to do anything any more, and something was handed over. */
export function isComplete(
  requests: readonly Pick<StoredRequest, "state" | "isRequired">[]
): boolean {
  return (
    requests.some(({ state }) => isThere(state)) &&
    !requests.some(({ state, isRequired }) => isRequired && isOpen(state))
  );
}

export const isLate = (
  { state, dueDate }: Pick<StoredRequest, "state" | "dueDate">,
  today: string
): boolean => isOpen(state) && !!dueDate && dueDate < today;

/** What is late first, then by deadline, what is done last. */
export const byNeed = (
  a: Pick<StoredRequest, "state" | "dueDate" | "isRequired">,
  b: Pick<StoredRequest, "state" | "dueDate" | "isRequired">
): number =>
  Number(!isOpen(a.state)) - Number(!isOpen(b.state)) ||
  (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") ||
  Number(b.isRequired) - Number(a.isRequired);

/** Asked for the same thing already? By words, not by capital letters. */
export const sameTitle = (a: string, b: string): boolean =>
  normalizeLabel(a) === normalizeLabel(b);

/** The deadline that is proposed; 0 days: none. */
export const proposedDeadline = (today: string, days: number): string | null =>
  days > 0 ? addDays(today, days) : null;

/** Days between two days. */
export const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000
  );
