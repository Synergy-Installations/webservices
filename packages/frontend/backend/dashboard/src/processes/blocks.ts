/**
 * The blocks an „Ablauf“ is made of: what they hold, how they are read, what
 * is missing in them and how they read in words. Pure, for the server and
 * the browser. What they really do: engine.ts.
 */
import {
  ACTION_KINDS,
  actionError,
  actionWords,
  placeholdersInWords,
  badText,
  conditionError,
  conditionWords,
  NEEDS_PERSON,
  NOT_CONFIRMED,
  readAction,
  readCondition,
  RULE_EVENTS,
  RULE_LIMITS,
  type RuleAction,
  type RuleCondition,
  type RuleNames,
  type RuleTrigger,
} from "../builder/rules";
import { asWritten, type Translate } from "../language/translate";
import { EVENT_LABELS, type EventName } from "../platform/eventNames";
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
  readNumber,
  readText,
} from "../platform/inputs";
import { REQUEST_LIMITS } from "../requests/request";
import { PROCESS_RIGHT_KEYS, type ProcessRight, rightWords } from "./rights";
import type { TreeBlock } from "./tree";

export const PROCESS_LIMITS = {
  processes: 30,
  /** In one process, with everything inside other blocks. */
  blocks: 40,
  depth: 4,
  paths: 5,
  conditions: RULE_LIMITS.conditions,
  name: RULE_LIMITS.name,
  text: 300,
  note: 1000,
  instruction: 2000,
  options: 6,
  option: 60,
  messages: 5,
  inputs: 10,
  days: 365,
  hours: 72,
  /** Of a free text of the assistant. */
  result: 4000,
  url: 500,
  webhookFields: 20,
} as const;

// --- Actions -------------------------------------------------------------

/** What a webhook can take along, besides the ids. */
export const WEBHOOK_FIELDS = {
  "project.title": "Name des Projekts",
  "customer.name": "Name des Kunden",
  "customer.email": "E-Mail-Adresse des Kunden",
  "customer.phone": "Telefonnummer des Kunden",
  "customer.address": "Adresse des Kunden",
  step: "Aktueller Schritt",
  services: "Leistungen",
  power: "Leistung in kWp",
  "offer.amount": "Betrag des Angebots",
} as const;
export type WebhookField = keyof typeof WEBHOOK_FIELDS;
/** An own field of the company: „field:<id>“. */
const OWN_FIELD = /^field:[a-z0-9][a-z0-9-]{0,39}$/;

/** What only an „Ablauf“ can do; the rest it shares with „Regeln“. */
export type ExtraAction =
  /** Everything the services of the project need and nobody has sent. */
  | {
      kind: "requestMissing";
      to: "customer" | "crew";
      days: number;
      confirmed: boolean;
    }
  /** Free days for the Montage, to choose from. */
  | {
      kind: "askDay";
      title: string;
      hint: string;
      /** How many days to choose from. */
      count: number;
      /** Not before so many days from now. */
      from: number;
      /** Until when to answer; 0: no deadline. */
      days: number;
      /** The day is reserved with the answer. */
      reserves: boolean;
      confirmed: boolean;
    }
  | { kind: "offerDraft" }
  | {
      kind: "taskFor";
      title: string;
      note: string;
      /** "": nobody in particular. */
      personId: string;
      /** 0: no deadline. */
      days: number;
    }
  | { kind: "setStep"; title: string }
  | { kind: "startProcess"; processId: string }
  | { kind: "webhook"; url: string; fields: string[] };

export type ProcessAction = RuleAction | ExtraAction;
export type ProcessActionKind = ProcessAction["kind"];

const EXTRA_KINDS: Record<ExtraAction["kind"], string> = {
  requestMissing: "Alles Fehlende anfordern",
  askDay: "Montagetermin vorschlagen",
  offerDraft: "Entwurf für das Angebot anlegen",
  taskFor: "Aufgabe mit Frist und Person anlegen",
  setStep: "Einen bestimmten Schritt setzen",
  startProcess: "Einen anderen Ablauf starten",
  webhook: "Ein anderes Programm verständigen",
};
export const PROCESS_ACTION_KINDS: Record<ProcessActionKind, string> = {
  ...ACTION_KINDS,
  ...EXTRA_KINDS,
};
export const isExtraAction = (action: ProcessAction): action is ExtraAction =>
  Object.prototype.hasOwnProperty.call(EXTRA_KINDS, action.kind);

// --- Conditions ----------------------------------------------------------

/** What only a branch can ask, besides everything a rule can ask. */
export type ExtraCondition =
  /** What the assistant chose in a block before. */
  | { kind: "result"; is: boolean; blockId: string; option: string }
  /** What the last „Warten“ was over with. */
  | { kind: "happened"; is: boolean; event: EventName }
  /** Something the customer has to send is still missing. */
  | { kind: "missing"; is: boolean }
  /** What came along with a webhook. */
  | { kind: "input"; is: boolean; key: string; text: string };
export type PathCondition = RuleCondition | ExtraCondition;
export type PathConditionKind = PathCondition["kind"];

const EXTRA_CONDITIONS: Record<ExtraCondition["kind"], string> = {
  result: "Ergebnis des Assistenten",
  happened: "Was zuletzt passiert ist",
  missing: "Ob noch etwas fehlt",
  input: "Angabe von außen",
};
export const EXTRA_CONDITION_KINDS = EXTRA_CONDITIONS;
export const isExtraCondition = (
  condition: PathCondition
): condition is ExtraCondition =>
  Object.prototype.hasOwnProperty.call(EXTRA_CONDITIONS, condition.kind);

// --- Blocks --------------------------------------------------------------

export type WaitUntil =
  /** One of these. */
  | { kind: "event"; events: EventName[] }
  /** Nothing required is open any more. */
  | { kind: "requests" }
  | { kind: "duration"; amount: number; unit: "hours" | "days" }
  | {
      kind: "date";
      /** The Montage, an own field with a date, or a day of the calendar. */
      of: "booking" | "field" | "day";
      fieldId: string;
      day: string;
      /** Days before (-2) or after it (3). */
      offset: number;
    };

/** „Spätestens nach … Tagen, dann …“ */
export interface Late {
  days: number;
  /** Empty: it simply goes on. */
  blocks: Block[];
}

export interface BranchPath {
  id: string;
  /** All of them. */
  conditions: PathCondition[];
  blocks: Block[];
}

/** A text the assistant may send as it is. */
export interface PreparedMessage {
  id: string;
  to: "customer" | "crew";
  subject: string;
  body: string;
}

export interface AssistantBlock {
  id: string;
  kind: "assistant";
  /** In plain words, by the administrator. */
  instruction: string;
  /** What it may do by itself. */
  allowed: ProcessRight[];
  messages: PreparedMessage[];
  /** What comes out of it. */
  result: "text" | "choice";
  /** With `choice`. */
  options: string[];
  /** How long its proposals wait for the office. */
  days: number;
  /** Somebody has read that it reaches customers without asking. */
  confirmed: boolean;
}

export type Block =
  | { id: string; kind: "action"; action: ProcessAction }
  | { id: string; kind: "wait"; until: WaitUntil; late: Late | null }
  | {
      id: string;
      kind: "branch";
      /** The first one whose conditions are all true. */
      paths: BranchPath[];
      otherwise: Block[];
    }
  | {
      id: string;
      kind: "approval";
      text: string;
      to: "office" | "person";
      personId: string;
      days: number;
      /** With a „Nein“, or if nobody answers in time; then it ends. */
      no: Block[];
    }
  | AssistantBlock
  | { id: string; kind: "end"; note: string };
export type BlockKind = Block["kind"];
// A block is one of the tree, whatever its kind.
export type BlockInTree = Block & TreeBlock;

export const BLOCK_KINDS: Record<BlockKind, string> = {
  action: "Etwas tun",
  wait: "Warten",
  branch: "Je nachdem",
  approval: "Um Zustimmung fragen",
  assistant: "Assistent",
  end: "Ende",
};
export const BLOCK_HELP: Record<BlockKind, string> = {
  action: "E-Mail, Aufgabe, Anforderung, Termin, Angebot und mehr",
  wait: "Bis etwas passiert, alles da ist oder einige Tage vergangen sind",
  branch: "Verschiedene Wege, zum Beispiel je nach Leistung",
  approval: "Jemand aus dem Büro sagt Ja oder Nein",
  assistant: "Claude führt eine Anweisung in einfachen Worten aus",
  end: "Hier ist der Ablauf fertig",
};

/** Waiting for these two can take forever, so it needs an end. */
export const needsLate = (until: WaitUntil): boolean =>
  until.kind === "event" ||
  until.kind === "requests" ||
  (until.kind === "date" && until.of !== "day");

// --- Reading -------------------------------------------------------------

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const isBlockId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

const line = (value: unknown, max: number): string =>
  readText(value).replace(/\s+/g, " ").slice(0, max);
const long = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value.replace(/\r\n?/g, "\n").trim().slice(0, max)
    : "";
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const whole = (value: unknown, min: number, max: number, standard: number) =>
  Math.min(Math.max(Math.round(readNumber(value) ?? standard), min), max);
const oneOf = <T extends string>(value: unknown, all: readonly T[]): T =>
  all.includes(value as T) ? (value as T) : all[0];
const idIn = (value: unknown) => (isDocumentId(value) ? value : "");
const eventIn = (value: unknown): EventName[] =>
  RULE_EVENTS.includes(value as EventName) ? [value as EventName] : [];
const unique = <T>(values: readonly T[]): T[] => Array.from(new Set(values));

function readExtraAction(value: Record<string, unknown>): ExtraAction | null {
  const days = whole(value.days, 0, PROCESS_LIMITS.days, 7);
  const confirmed = value.confirmed === true;
  switch (value.kind) {
    case "requestMissing":
      return {
        kind: "requestMissing",
        to: oneOf(value.to, ["customer", "crew"]),
        days,
        confirmed,
      };
    case "askDay":
      return {
        kind: "askDay",
        title: line(value.title, REQUEST_LIMITS.title),
        hint: readText(value.hint).slice(0, REQUEST_LIMITS.hint),
        count: whole(value.count, 1, REQUEST_LIMITS.days, 3),
        from: whole(value.from, 0, PROCESS_LIMITS.days, 7),
        days,
        reserves: value.reserves === true,
        confirmed,
      };
    case "offerDraft":
      return { kind: "offerDraft" };
    case "taskFor":
      return {
        kind: "taskFor",
        title: line(value.title, PROCESS_LIMITS.text),
        note: long(value.note, PROCESS_LIMITS.note),
        personId: idIn(value.personId),
        days,
      };
    case "setStep":
      return { kind: "setStep", title: line(value.title, 300) };
    case "startProcess":
      return {
        kind: "startProcess",
        processId: isBlockId(value.processId) ? value.processId : "",
      };
    case "webhook":
      return {
        kind: "webhook",
        url: readText(value.url).slice(0, PROCESS_LIMITS.url),
        fields: unique(
          list(value.fields).filter(
            (field): field is string =>
              typeof field === "string" &&
              (Object.prototype.hasOwnProperty.call(WEBHOOK_FIELDS, field) ||
                OWN_FIELD.test(field))
          )
        ).slice(0, PROCESS_LIMITS.webhookFields),
      };
    default:
      return null;
  }
}

export const readProcessAction = (value: unknown): ProcessAction | null =>
  isObject(value) ? (readExtraAction(value) ?? readAction(value)) : null;

export function readPathCondition(value: unknown): PathCondition | null {
  if (!isObject(value)) return null;
  const is = value.is !== false;
  switch (value.kind) {
    case "result":
      return {
        kind: "result",
        is,
        blockId: isBlockId(value.blockId) ? value.blockId : "",
        option: line(value.option, PROCESS_LIMITS.option),
      };
    case "happened":
      return {
        kind: "happened",
        is,
        event: eventIn(value.event)[0] ?? "offerAccepted",
      };
    case "missing":
      return { kind: "missing", is };
    case "input":
      return {
        kind: "input",
        is,
        key: readText(value.key).slice(0, 40),
        text: line(value.text, PROCESS_LIMITS.text),
      };
    default:
      return readCondition(value);
  }
}

function readUntil(value: unknown): WaitUntil {
  const input = isObject(value) ? value : {};
  switch (input.kind) {
    case "event":
      return {
        kind: "event",
        events: unique(list(input.events).flatMap(eventIn)).slice(0, 5),
      };
    case "requests":
      return { kind: "requests" };
    case "date":
      return {
        kind: "date",
        of: oneOf(input.of, ["booking", "field", "day"]),
        fieldId: readText(input.fieldId).slice(0, 40),
        day: isDayKey(input.day) ? input.day : "",
        offset: whole(input.offset, -60, PROCESS_LIMITS.days, 0),
      };
    default: {
      const unit = oneOf(input.unit, ["days", "hours"]);
      return {
        kind: "duration",
        unit,
        amount: whole(
          input.amount,
          0,
          unit === "hours" ? PROCESS_LIMITS.hours : PROCESS_LIMITS.days,
          3
        ),
      };
    }
  }
}

interface Reading {
  ids: Set<string>;
  /** What could not be read, or was too deep or too much. */
  lost: number;
}

function readOne(
  value: unknown,
  depth: number,
  reading: Reading
): Block | null {
  if (!isObject(value) || !isBlockId(value.id)) return null;
  if (reading.ids.has(value.id)) return null;
  if (reading.ids.size >= PROCESS_LIMITS.blocks) return null;
  const { id } = value;
  reading.ids.add(id);
  const inner = (blocks: unknown) => readList(blocks, depth + 1, reading);
  switch (value.kind) {
    case "action": {
      const action = readProcessAction(value.action);
      return action && { id, kind: "action", action };
    }
    case "wait": {
      const until = readUntil(value.until);
      const late = isObject(value.late) ? value.late : {};
      return {
        id,
        kind: "wait",
        until,
        late: needsLate(until)
          ? {
              days: whole(late.days, 1, PROCESS_LIMITS.days, 14),
              blocks: inner(late.blocks),
            }
          : null,
      };
    }
    case "branch": {
      const paths = list(value.paths)
        .slice(0, PROCESS_LIMITS.paths)
        .flatMap((path, index): BranchPath[] =>
          isObject(path)
            ? [
                {
                  id: isBlockId(path.id) ? path.id : `w${index + 1}`,
                  conditions: list(path.conditions)
                    .slice(0, PROCESS_LIMITS.conditions)
                    .flatMap((entry) => readPathCondition(entry) ?? []),
                  blocks: inner(path.blocks),
                },
              ]
            : []
        );
      return {
        id,
        kind: "branch",
        paths: paths.length
          ? paths
          : [{ id: "w1", conditions: [], blocks: [] }],
        otherwise: inner(value.otherwise),
      };
    }
    case "approval":
      return {
        id,
        kind: "approval",
        text: line(value.text, PROCESS_LIMITS.text),
        to: oneOf(value.to, ["office", "person"]),
        personId: idIn(value.personId),
        days: whole(value.days, 1, PROCESS_LIMITS.days, 7),
        no: inner(value.no),
      };
    case "assistant":
      return {
        id,
        kind: "assistant",
        instruction: long(value.instruction, PROCESS_LIMITS.instruction),
        allowed: PROCESS_RIGHT_KEYS.filter((right) =>
          list(value.allowed).includes(right)
        ),
        messages: list(value.messages)
          .slice(0, PROCESS_LIMITS.messages)
          .flatMap((entry, index): PreparedMessage[] =>
            isObject(entry)
              ? [
                  {
                    id: isBlockId(entry.id) ? entry.id : `n${index + 1}`,
                    to: oneOf(entry.to, ["customer", "crew"]),
                    subject: line(entry.subject, RULE_LIMITS.subject),
                    body: long(entry.body, RULE_LIMITS.body),
                  },
                ]
              : []
          ),
        result: oneOf(value.result, ["text", "choice"]),
        options: unique(
          list(value.options)
            .map((option) => line(option, PROCESS_LIMITS.option))
            .filter(Boolean)
        ).slice(0, PROCESS_LIMITS.options),
        days: whole(value.days, 1, PROCESS_LIMITS.days, 7),
        confirmed: value.confirmed === true,
      };
    case "end":
      return { id, kind: "end", note: line(value.note, PROCESS_LIMITS.text) };
    default:
      return null;
  }
}

function readList(value: unknown, depth: number, reading: Reading): Block[] {
  const all = list(value);
  if (depth > PROCESS_LIMITS.depth) {
    reading.lost += all.length;
    return [];
  }
  return all.flatMap((entry) => {
    const block = readOne(entry, depth, reading);
    if (!block) reading.lost += 1;
    return block ? [block] : [];
  });
}

/** `lost`: how many were left out because they do not fit. */
export function readBlocks(value: unknown): { blocks: Block[]; lost: number } {
  const reading: Reading = { ids: new Set(), lost: 0 };
  return { blocks: readList(value, 0, reading), lost: reading.lost };
}

// --- What is missing -----------------------------------------------------

export interface AboutProcess {
  id: string;
  /** False: it runs for the company, not for a project. */
  hasProject: boolean;
  /** Keys of what comes from outside. */
  inputs: readonly string[];
  /** Blocks of the assistant that stand before this one. */
  before: readonly AssistantBlock[];
  /** Other processes, by id. */
  others?: readonly string[];
}

export const INPUT_PREFIX = "angabe.";
export const RESULT_PLACEHOLDER = "ergebnis";

/** For texts nobody outside the office gets. */
const innerPlaceholders = ({ inputs, before }: AboutProcess): string[] => [
  ...inputs.map((key) => INPUT_PREFIX + key),
  ...(before.length ? [RESULT_PLACEHOLDER] : []),
];

const WITHOUT_PROJECT_TEXT =
  "Das geht nur, wenn der Ablauf für ein Projekt läuft.";

/** As a rule sees it, so that it says what it cannot do. */
const triggerFor = (hasProject: boolean): RuleTrigger =>
  hasProject
    ? { kind: "event", event: "submitCreated" }
    : { kind: "weekly", weekday: 1, each: "company" };

export function isHttpsAddress(url: string): boolean {
  try {
    const { protocol, username, password, hostname } = new URL(url);
    return (
      protocol === "https:" && !username && !password && hostname.includes(".")
    );
  } catch {
    return false;
  }
}

export function processActionError(
  action: ProcessAction,
  about: AboutProcess
): string | null {
  const also = innerPlaceholders(about);
  if (!isExtraAction(action)) {
    return actionError(action, triggerFor(about.hasProject), also)?.replace(
      "Das geht nur, wenn die Regel für jedes Projekt läuft.",
      WITHOUT_PROJECT_TEXT
    ) as string | null;
  }
  if (!about.hasProject && action.kind !== "webhook") {
    return WITHOUT_PROJECT_TEXT;
  }
  switch (action.kind) {
    case "requestMissing":
      return action.to === "customer" && !action.confirmed
        ? NOT_CONFIRMED
        : null;
    case "askDay":
      if (!action.title) return "Bitte schreiben, was gebraucht wird.";
      return action.confirmed ? null : NOT_CONFIRMED;
    case "taskFor":
      if (!action.title) return "Bitte schreiben, was zu tun ist.";
      return (
        badText(action.title, PROCESS_LIMITS.text, also) ??
        badText(action.note, PROCESS_LIMITS.note, also)
      );
    case "setStep":
      return action.title ? null : "Bitte einen Schritt eintragen.";
    case "startProcess":
      if (!action.processId) return "Bitte einen Ablauf wählen.";
      if (action.processId === about.id) {
        return "Ein Ablauf kann sich nicht selbst starten.";
      }
      return about.others && !about.others.includes(action.processId)
        ? "Diesen Ablauf gibt es nicht mehr."
        : null;
    case "webhook":
      if (!action.url) return "Bitte eine Adresse eintragen.";
      return isHttpsAddress(action.url)
        ? null
        : "Bitte eine Adresse, die mit https:// beginnt.";
    default:
      return null;
  }
}

export function pathConditionError(
  condition: PathCondition,
  about: AboutProcess
): string | null {
  if (!isExtraCondition(condition)) {
    return about.hasProject ? conditionError(condition) : WITHOUT_PROJECT_TEXT;
  }
  switch (condition.kind) {
    case "result": {
      const block = about.before.find(({ id }) => id === condition.blockId);
      if (!block || block.result !== "choice") {
        return "Davor braucht es einen Assistenten, der eine Antwort auswählt.";
      }
      return block.options.includes(condition.option)
        ? null
        : "Bitte eine Antwort wählen.";
    }
    case "missing":
      return about.hasProject ? null : WITHOUT_PROJECT_TEXT;
    case "input":
      if (!about.inputs.includes(condition.key)) {
        return "Bitte eine Angabe wählen.";
      }
      return condition.text ? null : "Bitte einen Wert eintragen.";
    default:
      return null;
  }
}

/** What is missing in this block itself, not in the blocks inside it. */
export function blockError(block: Block, about: AboutProcess): string | null {
  switch (block.kind) {
    case "action":
      return processActionError(block.action, about);
    case "wait": {
      const { until } = block;
      if (!about.hasProject && until.kind !== "duration") {
        if (until.kind !== "date" || until.of !== "day") {
          return WITHOUT_PROJECT_TEXT;
        }
      }
      if (until.kind === "event") {
        return until.events.length ? null : "Bitte wählen, was passieren soll.";
      }
      if (until.kind === "duration") {
        return until.amount > 0
          ? null
          : "Bitte eintragen, wie lange gewartet wird.";
      }
      if (until.kind !== "date") return null;
      if (until.of === "day" && !until.day) return "Bitte einen Tag wählen.";
      return until.of === "field" && !until.fieldId
        ? "Bitte ein Feld wählen."
        : null;
    }
    case "branch":
      for (const { conditions } of block.paths) {
        if (!conditions.length) {
          return "Bitte wählen, wann dieser Weg gilt.";
        }
        for (const condition of conditions) {
          const error = pathConditionError(condition, about);
          if (error) return error;
        }
      }
      return null;
    case "approval":
      if (!block.text) return "Bitte schreiben, worum es geht.";
      if (block.to === "person" && !block.personId) return NEEDS_PERSON;
      return badText(block.text, PROCESS_LIMITS.text, innerPlaceholders(about));
    case "assistant": {
      if (!about.hasProject) return WITHOUT_PROJECT_TEXT;
      if (!block.instruction) {
        return "Bitte schreiben, was der Assistent tun soll.";
      }
      if (block.result === "choice" && block.options.length < 2) {
        return "Bitte mindestens zwei Antworten zur Auswahl eintragen.";
      }
      if (block.allowed.includes("messages")) {
        if (!block.messages.length) {
          return "Bitte mindestens eine Nachricht vorbereiten.";
        }
        for (const { subject, body } of block.messages) {
          if (!subject || !body) return "Bitte Betreff und Text eintragen.";
          // Never anything from outside: customers get it.
          const error =
            badText(subject, RULE_LIMITS.subject) ??
            badText(body, RULE_LIMITS.body);
          if (error) return error;
        }
      }
      return reachesCustomers(block) && !block.confirmed ? NOT_CONFIRMED : null;
    }
    default:
      return null;
  }
}

/** Does this block itself write to customers without a person in between? */
export function reachesCustomers(block: Block): boolean {
  if (block.kind === "action") {
    const { action } = block;
    return (
      action.kind === "askDay" ||
      ((action.kind === "mail" ||
        action.kind === "request" ||
        action.kind === "requestMissing") &&
        action.to === "customer")
    );
  }
  return (
    block.kind === "assistant" &&
    (block.allowed.includes("requests") ||
      (block.allowed.includes("messages") &&
        block.messages.some(({ to }) => to === "customer")))
  );
}

// --- In words ------------------------------------------------------------

export interface ProcessNames extends RuleNames {
  process?: (id: string) => string | undefined;
  input?: (key: string) => string | undefined;
}

/** „8 Tage lang“ */
const dayCount = (days: number) => `${days} ${days === 1 ? "Tag" : "Tage"}`;
/** „nach 8 Tagen“, „in 8 Tagen“ */
export const inDays = (days: number) =>
  `${days} ${days === 1 ? "Tag" : "Tagen"}`;

/** What only a process has: details from outside and the assistant’s result. */
const placeholderWords =
  (names: ProcessNames, t: Translate) =>
  (name: string): string | undefined => {
    if (name === RESULT_PLACEHOLDER) return t("Ergebnis des Assistenten");
    if (!name.startsWith(INPUT_PREFIX)) return undefined;
    const key = name.slice(INPUT_PREFIX.length);
    return names.input?.(key) || key;
  };

export function processActionWords(
  action: ProcessAction,
  names: ProcessNames = {},
  t: Translate = asWritten
): string {
  const placeholder = placeholderWords(names, t);
  if (!isExtraAction(action)) {
    return actionWords(action, { ...names, placeholder }, t);
  }
  switch (action.kind) {
    case "requestMissing":
      return t(
        action.to === "customer"
          ? "vom Kunden anfordern, was noch fehlt"
          : "vom Montageteam anfordern, was noch fehlt"
      );
    case "askDay":
      return t(
        `dem Kunden ${action.count} ${action.count === 1 ? "freien Tag" : "freie Tage"} für die Montage vorschlagen`
      );
    case "offerDraft":
      return t("einen Entwurf für das Angebot anlegen");
    case "taskFor": {
      const who = action.personId
        ? (names.person?.(action.personId) ?? t("eine Person"))
        : t("das Büro");
      const title = placeholdersInWords(action.title, t, placeholder);
      return action.days
        ? t(
            `Aufgabe für ${who}, fällig nach ${inDays(action.days)}: „${title}“`
          )
        : t(`Aufgabe für ${who}: „${title}“`);
    }
    case "setStep":
      return t(`das Projekt auf den Schritt „${action.title}“ setzen`);
    case "startProcess":
      return t(
        `den Ablauf „${names.process?.(action.processId) ?? "?"}“ starten`
      );
    case "webhook": {
      let host = action.url;
      try {
        host = new URL(action.url).hostname;
      } catch {
        // Not finished yet.
      }
      return host
        ? t(`ein anderes Programm verständigen: ${host}`)
        : t(PROCESS_ACTION_KINDS.webhook);
    }
  }
}

export function pathConditionWords(
  condition: PathCondition,
  names: ProcessNames = {},
  t: Translate = asWritten
): string {
  if (!isExtraCondition(condition)) return conditionWords(condition, names, t);
  switch (condition.kind) {
    case "result":
      return t(
        `der Assistent sagt ${condition.is ? "" : "nicht "}„${condition.option}“`
      );
    case "happened": {
      const event = t(EVENT_LABELS[condition.event]);
      return condition.is
        ? t(`zuletzt passiert ist „${event}“`)
        : t(`„${event}“ ist nicht passiert`);
    }
    case "missing":
      return t(
        condition.is
          ? "vom Kunden fehlt noch etwas"
          : "vom Kunden fehlt nichts mehr"
      );
    case "input":
      return t(
        `„${names.input?.(condition.key) ?? condition.key}“ ist ${condition.is ? "" : "nicht "}„${condition.text}“`
      );
  }
}

export const pathWords = (
  { conditions }: Pick<BranchPath, "conditions">,
  names: ProcessNames = {},
  t: Translate = asWritten
): string =>
  conditions.length
    ? conditions
        .map((condition) => pathConditionWords(condition, names, t))
        .join(` ${t("und")} `)
    : t("noch offen");

function untilWords(until: WaitUntil, names: ProcessNames, t: Translate) {
  switch (until.kind) {
    case "event":
      return t(
        `Warten auf: ${until.events.map((event) => t(EVENT_LABELS[event])).join(` ${t("oder")} `) || t("noch offen")}`
      );
    case "requests":
      return t("Warten, bis alles Angeforderte da ist");
    case "duration":
      return until.unit === "days"
        ? t(`${dayCount(until.amount)} warten`)
        : t(
            `${until.amount} ${until.amount === 1 ? "Stunde" : "Stunden"} warten`
          );
    case "date": {
      if (until.of === "day") {
        return until.day
          ? t(`Warten bis ${formatDay(until.day)}`)
          : t("Warten bis zu einem Tag");
      }
      const what =
        until.of === "booking"
          ? t("Montagetermin")
          : (names.field?.(until.fieldId) ?? t("Eigenes Feld"));
      if (!until.offset) return t(`Warten bis zum Tag „${what}“`);
      return until.offset < 0
        ? t(`Warten bis ${dayCount(-until.offset)} vor „${what}“`)
        : t(`Warten bis ${dayCount(until.offset)} nach „${what}“`);
    }
  }
}

const capital = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** One sentence for the diagram; what is inside stands below it. */
export function blockWords(
  block: Block,
  names: ProcessNames = {},
  t: Translate = asWritten
): string {
  switch (block.kind) {
    case "action":
      return capital(processActionWords(block.action, names, t));
    case "wait":
      return untilWords(block.until, names, t);
    case "branch":
      return t("Je nachdem");
    case "approval":
      return t(
        `Um Zustimmung fragen: ${block.to === "person" ? (names.person?.(block.personId) ?? t("eine Person")) : t("das Büro")}`
      );
    case "assistant":
      return t("Der Assistent führt eine Anweisung aus");
    case "end":
      return t("Ende");
  }
}

/** What stands below the sentence; "" = nothing. */
export function blockDetail(
  block: Block,
  t: Translate = asWritten,
  names: ProcessNames = {}
): string {
  const words = (text: string) =>
    placeholdersInWords(text, t, placeholderWords(names, t));
  switch (block.kind) {
    case "approval":
      return words(block.text);
    case "assistant":
      return block.instruction;
    case "end":
      return block.note;
    case "action":
      return block.action.kind === "mail" ? words(block.action.body) : "";
    case "wait":
      return block.late
        ? t(`Spätestens nach ${inDays(block.late.days)} geht es weiter.`)
        : "";
    default:
      return "";
  }
}

export const allowedWords = (
  { allowed }: Pick<AssistantBlock, "allowed">,
  t: Translate = asWritten
): string =>
  allowed.length
    ? t(`Darf von selbst: ${rightWords(allowed, t)}`)
    : t("Darf von selbst nichts, schlägt dem Büro alles vor");

/** Name of an inner list, above its blocks. */
export function listWords(
  block: Block,
  key: string,
  names: ProcessNames = {},
  t: Translate = asWritten
): string {
  if (key === "late" && block.kind === "wait" && block.late) {
    return t(`Kommt ${dayCount(block.late.days)} lang nichts`);
  }
  if (key === "no" && block.kind === "approval") {
    return t(`Bei Nein, oder nach ${inDays(block.days)} ohne Antwort`);
  }
  if (key === "else") return t("Sonst");
  const path =
    block.kind === "branch"
      ? block.paths.find(({ id }) => key === `path:${id}`)
      : undefined;
  return path ? t(`Wenn: ${pathWords(path, names, t)}`) : "";
}

// --- To start with -------------------------------------------------------

export const EMPTY_EXTRA_ACTIONS: {
  [K in ExtraAction["kind"]]: ExtraAction;
} = {
  requestMissing: {
    kind: "requestMissing",
    to: "customer",
    days: 7,
    confirmed: false,
  },
  askDay: {
    kind: "askDay",
    title: "Welcher Tag passt für die Montage?",
    hint: "",
    count: 3,
    from: 14,
    days: 7,
    reserves: false,
    confirmed: false,
  },
  offerDraft: { kind: "offerDraft" },
  taskFor: { kind: "taskFor", title: "", note: "", personId: "", days: 3 },
  setStep: { kind: "setStep", title: "" },
  startProcess: { kind: "startProcess", processId: "" },
  webhook: { kind: "webhook", url: "", fields: [] },
};

export const EMPTY_EXTRA_CONDITIONS: {
  [K in ExtraCondition["kind"]]: ExtraCondition;
} = {
  result: { kind: "result", is: true, blockId: "", option: "" },
  happened: { kind: "happened", is: true, event: "offerAccepted" },
  missing: { kind: "missing", is: true },
  input: { kind: "input", is: true, key: "", text: "" },
};

export function newBlock(kind: BlockKind, id: string): Block {
  switch (kind) {
    case "action":
      return {
        id,
        kind,
        action: { kind: "notify", to: "office", personId: "", text: "" },
      };
    case "wait":
      return {
        id,
        kind,
        until: { kind: "duration", amount: 3, unit: "days" },
        late: null,
      };
    case "branch":
      return {
        id,
        kind,
        paths: [{ id: "w1", conditions: [], blocks: [] }],
        otherwise: [],
      };
    case "approval":
      return {
        id,
        kind,
        text: "",
        to: "office",
        personId: "",
        days: 7,
        no: [],
      };
    case "assistant":
      return {
        id,
        kind,
        instruction: "",
        allowed: [],
        messages: [],
        result: "text",
        options: [],
        days: 7,
        confirmed: false,
      };
    case "end":
      return { id, kind, note: "" };
  }
}
