/**
 * „Regeln“: when this happens, do that. Pure, for the server and the
 * browser. What it really does: ruleActions.ts, when it runs:
 * runAutomations.ts.
 *
 * What a rule can do is this list and nothing else. It never releases an
 * offer or an invoice, deletes nothing and changes no rights of a login.
 */
import { EVENT_LABELS, type EventName } from "../platform/eventNames";
import type { NamedChange } from "../platform/features";
import {
  isDocumentId,
  isObject,
  readNumber,
  readText,
} from "../platform/inputs";
import { centsToInput, formatCents } from "../platform/money";
import {
  isSubmitSource,
  SUBMIT_SOURCE_LABELS,
  type SubmitSource,
} from "../submits/submitSources";
import { brokenPlaceholders, placeholdersIn } from "./textFormat";

export const WEEKDAYS = {
  1: "Montag",
  2: "Dienstag",
  3: "Mittwoch",
  4: "Donnerstag",
  5: "Freitag",
  6: "Samstag",
  7: "Sonntag",
} as const;
export type Weekday = keyof typeof WEEKDAYS;

/**
 * What a rule can wait for. „Rechnung bezahlt“ comes in as soon as something
 * sends it (platform/eventNames.ts).
 */
export const RULE_EVENTS = (Object.keys(EVENT_LABELS) as EventName[]).filter(
  (event) => event !== "invoicePaid"
);

/** Events whose day can still be found later (pastEvents.ts). */
export const LATER_EVENTS = [
  "submitCreated",
  "stepChanged",
  "offerSent",
  "offerAccepted",
  "offerDeclined",
  "bookingCreated",
  "invoiceReleased",
  "projectClosed",
] as const satisfies readonly EventName[];

export type RuleTrigger =
  /** Right when it happens. */
  | { kind: "event"; event: EventName }
  /** So many days later, in the morning. */
  | { kind: "after"; event: EventName; days: number }
  /** For each open project, or once for the office. */
  | { kind: "weekly"; weekday: Weekday; each: "project" | "company" };

export const TRIGGER_KINDS: Record<RuleTrigger["kind"], string> = {
  event: "sofort, wenn etwas passiert",
  after: "einige Tage danach",
  weekly: "jede Woche",
};

export type RuleCondition =
  | { kind: "source"; sources: SubmitSource[] }
  | { kind: "step"; is: boolean; title: string }
  /** kWp */
  | { kind: "power"; op: "min" | "max"; value: number }
  /** Of the newest offer, with tax. */
  | { kind: "amount"; op: "min" | "max"; cents: number }
  | { kind: "offerAnswered"; is: boolean }
  /** Takes part in the project. */
  | { kind: "person"; is: boolean; personId: string }
  | {
      kind: "field";
      fieldId: string;
      op: "is" | "isNot" | "filled" | "empty" | "min" | "max";
      /** As the field stores it; for „mehrere aus einer Liste“ one of them. */
      value: string | number | boolean | null;
    };
export type ConditionKind = RuleCondition["kind"];

export const CONDITION_KINDS: Record<ConditionKind, string> = {
  source: "Woher die Anfrage kommt",
  step: "Aktueller Schritt",
  power: "Leistung in kWp",
  amount: "Betrag des Angebots",
  offerAnswered: "Antwort auf das Angebot",
  person: "Beteiligte Person",
  field: "Eigenes Feld",
};

export type RuleAction =
  | {
      kind: "mail";
      to: "customer" | "office" | "person";
      personId: string;
      subject: string;
      body: string;
      /** Somebody has read that it goes to customers without asking. */
      confirmed: boolean;
    }
  | { kind: "notify"; to: "office" | "person"; personId: string; text: string }
  | { kind: "task"; title: string; needsPhoto: boolean }
  | { kind: "addPerson"; personId: string }
  | { kind: "nextStep" }
  | {
      kind: "setField";
      fieldId: string;
      value: string | number | boolean | null;
    }
  | { kind: "template"; templateKey: string };
export type ActionKind = RuleAction["kind"];

export const ACTION_KINDS: Record<ActionKind, string> = {
  mail: "E-Mail senden",
  notify: "Mitteilung an Mitarbeiter",
  task: "Aufgabe anlegen",
  addPerson: "Person hinzufügen",
  nextStep: "Einen Schritt weiter",
  setField: "Eigenes Feld ausfüllen",
  template: "Schritte aus einer Vorlage anlegen",
};

/** Without a project these make sense, too. */
export const WITHOUT_PROJECT: readonly ActionKind[] = ["mail", "notify"];

export interface Rule {
  id: string;
  name: string;
  isOn: boolean;
  trigger: RuleTrigger;
  /** All of them have to be true. */
  conditions: RuleCondition[];
  /** One after the other. */
  actions: RuleAction[];
  /** When it was switched on or got another trigger; set by the server. */
  since: string | null;
}

export interface RuleSetup {
  rules: Rule[];
}

export const RULE_LIMITS = {
  rules: 50,
  name: 80,
  conditions: 6,
  actions: 5,
  days: 365,
  subject: 200,
  body: 3000,
  text: 300,
  /** Rules that set each other off: no further than this. */
  chain: 3,
} as const;

/** {{…}} in the texts of a rule. */
export const RULE_PLACEHOLDERS: Record<
  string,
  { label: string; sample: string }
> = {
  "kunde.name": { label: "Name des Kunden", sample: "Eva Muster" },
  "projekt.name": { label: "Projekt", sample: "Dach Muster" },
  "schritt.name": { label: "Aktueller Schritt", sample: "Montage" },
  "firma.name": { label: "Name der Firma", sample: "Muster Montagen" },
};

// --- Reading -------------------------------------------------------------

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const isKeyOf = <T extends object>(object: T, key: unknown): key is keyof T =>
  (typeof key === "string" || typeof key === "number") &&
  Object.prototype.hasOwnProperty.call(object, key);
const oneOf = <T extends string>(value: unknown, all: readonly T[]): T =>
  all.includes(value as T) ? (value as T) : all[0];
const idIn = (value: unknown) => (isDocumentId(value) ? value : "");
const scalar = (value: unknown): string | number | boolean | null =>
  typeof value === "string"
    ? value.trim().slice(0, 300)
    : typeof value === "number" && Number.isFinite(value)
      ? value
      : typeof value === "boolean"
        ? value
        : null;

export function readTrigger(value: unknown): RuleTrigger {
  const input = isObject(value) ? value : {};
  const event = isKeyOf(EVENT_LABELS, input.event)
    ? input.event
    : "submitCreated";
  if (input.kind === "after") {
    const days = readNumber(input.days);
    return {
      kind: "after",
      event: (LATER_EVENTS as readonly EventName[]).includes(event)
        ? event
        : "submitCreated",
      days: days === null ? 0 : Math.round(days),
    };
  }
  if (input.kind === "weekly") {
    const weekday = Number(input.weekday);
    return {
      kind: "weekly",
      weekday: isKeyOf(WEEKDAYS, weekday) ? weekday : 1,
      each: input.each === "company" ? "company" : "project",
    };
  }
  return { kind: "event", event };
}

function readCondition(value: unknown): RuleCondition | null {
  if (!isObject(value)) return null;
  const is = value.is !== false;
  const op = oneOf(value.op, ["min", "max"]);
  switch (value.kind) {
    case "source":
      return {
        kind: "source",
        sources: Array.from(
          new Set(
            (Array.isArray(value.sources) ? value.sources : []).filter(
              isSubmitSource
            )
          )
        ),
      };
    case "step":
      return { kind: "step", is, title: readText(value.title).slice(0, 300) };
    case "power":
      return { kind: "power", op, value: readNumber(value.value) ?? 0 };
    case "amount":
      return {
        kind: "amount",
        op,
        cents: Math.round(readNumber(value.cents) ?? 0),
      };
    case "offerAnswered":
      return { kind: "offerAnswered", is };
    case "person":
      return { kind: "person", is, personId: idIn(value.personId) };
    case "field":
      return {
        kind: "field",
        fieldId: readText(value.fieldId).slice(0, 40),
        op: oneOf(value.op, ["is", "isNot", "filled", "empty", "min", "max"]),
        value: scalar(value.value),
      };
    default:
      return null;
  }
}

function readAction(value: unknown): RuleAction | null {
  if (!isObject(value)) return null;
  const personId = idIn(value.personId);
  const long = (text: unknown) =>
    typeof text === "string" ? text.replace(/\r\n?/g, "\n").trim() : "";
  switch (value.kind) {
    case "mail":
      return {
        kind: "mail",
        to: oneOf(value.to, ["office", "customer", "person"]),
        personId,
        subject: readText(value.subject).replace(/\s+/g, " "),
        body: long(value.body),
        confirmed: value.confirmed === true,
      };
    case "notify":
      return {
        kind: "notify",
        to: oneOf(value.to, ["office", "person"]),
        personId,
        text: readText(value.text).replace(/\s+/g, " "),
      };
    case "task":
      return {
        kind: "task",
        title: readText(value.title).replace(/\s+/g, " "),
        needsPhoto: value.needsPhoto === true,
      };
    case "addPerson":
      return { kind: "addPerson", personId };
    case "nextStep":
      return { kind: "nextStep" };
    case "setField":
      return {
        kind: "setField",
        fieldId: readText(value.fieldId).slice(0, 40),
        value: scalar(value.value),
      };
    case "template":
      return {
        kind: "template",
        templateKey: readText(value.templateKey).slice(0, 80),
      };
    default:
      return null;
  }
}

/** One rule as stored or sent; null if it makes no sense at all. */
function readRule(value: unknown): Rule | null {
  if (!isObject(value)) return null;
  const { id, since } = value;
  if (typeof id !== "string" || !ID.test(id)) return null;
  const list = <T>(entries: unknown, read: (entry: unknown) => T | null) =>
    (Array.isArray(entries) ? entries : []).flatMap((entry) => {
      const known = read(entry);
      return known ? [known] : [];
    });
  return {
    id,
    name: readText(value.name),
    isOn: value.isOn === true,
    trigger: readTrigger(value.trigger),
    conditions: list(value.conditions, readCondition).slice(
      0,
      RULE_LIMITS.conditions
    ),
    actions: list(value.actions, readAction).slice(0, RULE_LIMITS.actions),
    since:
      typeof since === "string" && !Number.isNaN(Date.parse(since))
        ? since
        : null,
  };
}

const badText = (text: string, max: number): string | null => {
  const unknown = [
    ...placeholdersIn(text)
      .filter((name) => !isKeyOf(RULE_PLACEHOLDERS, name))
      .map((name) => `{{${name}}}`),
    ...brokenPlaceholders(text),
  ];
  if (unknown.length) {
    return `Diesen Platzhalter gibt es hier nicht: ${unknown[0]}`;
  }
  return text.length > max ? `Bitte höchstens ${max} Zeichen.` : null;
};

const NEEDS_PERSON = "Bitte eine Person wählen.";

function conditionError(condition: RuleCondition): string | null {
  switch (condition.kind) {
    case "source":
      return condition.sources.length ? null : "Bitte mindestens eine wählen.";
    case "step":
      return condition.title ? null : "Bitte einen Schritt eintragen.";
    case "power":
      return condition.value > 0 ? null : "Bitte eine Zahl über 0 eintragen.";
    case "amount":
      return condition.cents > 0 ? null : "Bitte einen Betrag eintragen.";
    case "person":
      return condition.personId ? null : NEEDS_PERSON;
    case "field":
      if (!condition.fieldId) return "Bitte ein Feld wählen.";
      return ["filled", "empty"].includes(condition.op) ||
        (condition.value !== null && condition.value !== "")
        ? null
        : "Bitte einen Wert wählen.";
    default:
      return null;
  }
}

function actionError(action: RuleAction, trigger: RuleTrigger): string | null {
  if (
    trigger.kind === "weekly" &&
    trigger.each === "company" &&
    (!WITHOUT_PROJECT.includes(action.kind) ||
      (action.kind === "mail" && action.to === "customer"))
  ) {
    return "Das geht nur, wenn die Regel für jedes Projekt läuft.";
  }
  switch (action.kind) {
    case "mail":
      if (action.to === "person" && !action.personId) return NEEDS_PERSON;
      if (!action.subject || !action.body) {
        return "Bitte Betreff und Text eintragen.";
      }
      return (
        badText(action.subject, RULE_LIMITS.subject) ??
        badText(action.body, RULE_LIMITS.body) ??
        (action.to === "customer" && !action.confirmed
          ? "Bitte bestätigen, dass die E-Mail ohne Rückfrage an Kunden geht."
          : null)
      );
    case "notify":
      if (action.to === "person" && !action.personId) return NEEDS_PERSON;
      if (!action.text) return "Bitte einen Text eintragen.";
      return badText(action.text, RULE_LIMITS.text);
    case "task":
      if (!action.title) return "Bitte schreiben, was zu tun ist.";
      return badText(action.title, RULE_LIMITS.text);
    case "addPerson":
      return action.personId ? null : NEEDS_PERSON;
    case "setField":
      return action.fieldId ? null : "Bitte ein Feld wählen.";
    case "template":
      return action.templateKey ? null : "Bitte eine Vorlage wählen.";
    default:
      return null;
  }
}

/** What is missing in „Wenn“ and „nur wenn“: „trigger“, „conditions.0“ … */
export function whenErrors({
  trigger,
  conditions,
}: Pick<Rule, "trigger" | "conditions">): Record<string, string> {
  const errors: Record<string, string> = {};
  if (
    trigger.kind === "after" &&
    (trigger.days < 1 || trigger.days > RULE_LIMITS.days)
  ) {
    errors.trigger = `Bitte 1 bis ${RULE_LIMITS.days} Tage eintragen.`;
  }
  conditions.forEach((condition, index) => {
    const error = conditionError(condition);
    if (error) errors[`conditions.${index}`] = error;
  });
  return errors;
}

/** What is missing in a rule, also „name“, „actions“ and „actions.0“ … */
export function ruleErrors(rule: Rule): Record<string, string> {
  const errors = whenErrors(rule);
  if (!rule.name) errors.name = "Bitte einen Namen eintragen.";
  else if (rule.name.length > RULE_LIMITS.name) {
    errors.name = `Bitte höchstens ${RULE_LIMITS.name} Zeichen.`;
  }
  if (!rule.actions.length) {
    errors.actions = "Bitte wählen, was die Regel tun soll.";
  }
  rule.actions.forEach((action, index) => {
    const error = actionError(action, rule.trigger);
    if (error) errors[`actions.${index}`] = error;
  });
  return errors;
}

/** Tolerant: a rule that is not complete stays, but does not run. */
export function readRuleSetup(stored: unknown): RuleSetup {
  const all =
    isObject(stored) && Array.isArray(stored.rules) ? stored.rules : [];
  const ids = new Set<string>();
  return {
    rules: all.slice(0, RULE_LIMITS.rules).flatMap((value) => {
      const rule = readRule(value);
      if (!rule || ids.has(rule.id)) return [];
      ids.add(rule.id);
      return [
        Object.keys(ruleErrors(rule)).length ? { ...rule, isOn: false } : rule,
      ];
    }),
  };
}

/** Errors by „<id>.actions.0“. A switched off rule may be unfinished. */
export function parseRuleSetup(
  body: unknown
): { value: RuleSetup } | { errors: Record<string, string> } {
  const all = isObject(body) && Array.isArray(body.rules) ? body.rules : null;
  if (!all) return { errors: { rules: "Bitte die Eingaben prüfen." } };
  if (all.length > RULE_LIMITS.rules) {
    return { errors: { rules: `Höchstens ${RULE_LIMITS.rules} Regeln.` } };
  }
  const errors: Record<string, string> = {};
  const ids = new Set<string>();
  const rules = all.flatMap((value) => {
    const rule = readRule(value);
    if (!rule || ids.has(rule.id)) {
      errors.rules = "Eine Regel passt nicht mehr. Bitte neu laden.";
      return [];
    }
    ids.add(rule.id);
    for (const [field, message] of Object.entries(ruleErrors(rule))) {
      if (rule.isOn || field === "name") {
        errors[`${rule.id}.${field}`] = message;
      }
    }
    return [rule];
  });
  return Object.keys(errors).length ? { errors } : { value: { rules } };
}

/**
 * Since when each rule counts: what happened before it was switched on does
 * not set it off afterwards.
 */
export const withSince = (
  before: RuleSetup,
  after: RuleSetup,
  now: Date = new Date()
): RuleSetup => ({
  rules: after.rules.map((rule) => {
    const old = before.rules.find(({ id }) => id === rule.id);
    const goesOn =
      !!old?.since &&
      old.isOn &&
      rule.isOn &&
      JSON.stringify(old.trigger) === JSON.stringify(rule.trigger);
    return {
      ...rule,
      since: !rule.isOn ? null : goesOn ? old.since : now.toISOString(),
    };
  }),
});

/** For another company: without people, and nothing runs until it is read. */
export const rulesForOthers = ({ rules }: RuleSetup): RuleSetup => ({
  rules: rules.map((rule) => ({
    ...rule,
    isOn: false,
    since: null,
    conditions: rule.conditions.map((condition) =>
      condition.kind === "person" ? { ...condition, personId: "" } : condition
    ),
    actions: rule.actions.map((action) => ({
      ...action,
      ...("personId" in action ? { personId: "" } : {}),
      ...("confirmed" in action ? { confirmed: false } : {}),
    })) as RuleAction[],
  })),
});

// --- Does it apply? ------------------------------------------------------

/** What is known about a project when a rule looks at it. */
export interface RuleFacts {
  source: SubmitSource;
  stepTitle: string;
  /** 0: not known. */
  kWp: number;
  /** Of the newest offer with tax; null without one. */
  amountCents: number | null;
  offerAnswered: boolean;
  /** Mongo ids of everybody who takes part. */
  personIds: readonly string[];
  /** By the id of the field. */
  values: Readonly<Record<string, unknown>>;
}

const sameWords = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function fieldApplies(
  { op, value }: Extract<RuleCondition, { kind: "field" }>,
  stored: unknown
): boolean {
  const isEmpty =
    stored === undefined ||
    stored === null ||
    stored === "" ||
    (Array.isArray(stored) && !stored.length);
  switch (op) {
    case "filled":
      return !isEmpty;
    case "empty":
      return isEmpty;
    case "min":
    case "max": {
      const limit = readNumber(value);
      // Days („2027-03-01“) compare as text.
      const pair: [unknown, unknown] =
        typeof stored === "number" ? [stored, limit] : [stored, value];
      if (isEmpty || pair[1] === null || typeof pair[0] !== typeof pair[1]) {
        return false;
      }
      return op === "min"
        ? (pair[0] as number) >= (pair[1] as number)
        : (pair[0] as number) <= (pair[1] as number);
    }
    default: {
      const is = Array.isArray(stored)
        ? stored.includes(value)
        : typeof stored === "number"
          ? stored === readNumber(value)
          : typeof stored === "string" && typeof value === "string"
            ? sameWords(stored, value)
            : stored === value;
      return op === "is" ? is : !is;
    }
  }
}

export function applies(condition: RuleCondition, facts: RuleFacts): boolean {
  switch (condition.kind) {
    case "source":
      return condition.sources.includes(facts.source);
    case "step":
      return sameWords(facts.stepTitle, condition.title) === condition.is;
    case "power":
      return (
        facts.kWp > 0 &&
        (condition.op === "min"
          ? facts.kWp >= condition.value
          : facts.kWp <= condition.value)
      );
    case "amount":
      return (
        facts.amountCents !== null &&
        (condition.op === "min"
          ? facts.amountCents >= condition.cents
          : facts.amountCents <= condition.cents)
      );
    case "offerAnswered":
      return facts.offerAnswered === condition.is;
    case "person":
      return facts.personIds.includes(condition.personId) === condition.is;
    case "field":
      return fieldApplies(condition, facts.values[condition.fieldId]);
  }
}

export const allApply = (rule: Pick<Rule, "conditions">, facts: RuleFacts) =>
  rule.conditions.every((condition) => applies(condition, facts));

// --- In words ------------------------------------------------------------

/** Names for what a rule only knows by its id. */
export interface RuleNames {
  person?: (id: string) => string | undefined;
  field?: (id: string) => string | undefined;
  /** „Ja“, the label of a choice, a number with its unit. */
  fieldValue?: (id: string, value: unknown) => string | undefined;
  template?: (key: string) => string | undefined;
}

export function triggerWords(trigger: RuleTrigger): string {
  switch (trigger.kind) {
    case "event":
      return `Sofort bei „${EVENT_LABELS[trigger.event]}“`;
    case "after":
      return `${trigger.days} ${trigger.days === 1 ? "Tag" : "Tage"} nach „${EVENT_LABELS[trigger.event]}“`;
    case "weekly":
      return `Jeden ${WEEKDAYS[trigger.weekday]}${trigger.each === "project" ? ", für jedes offene Projekt" : ""}`;
  }
}

const limitWords = (op: string, value: string) =>
  op === "min" ? `mindestens ${value}` : `höchstens ${value}`;

export function conditionWords(
  condition: RuleCondition,
  names: RuleNames = {}
): string {
  const somebody = (id: string) => names.person?.(id) ?? "eine Person";
  switch (condition.kind) {
    case "source":
      return `die Anfrage kommt von: ${condition.sources.map((source) => SUBMIT_SOURCE_LABELS[source]).join(" oder ")}`;
    case "step":
      return `der Schritt ist ${condition.is ? "" : "nicht "}„${condition.title}“`;
    case "power":
      return `die Leistung ist ${limitWords(condition.op, `${String(condition.value).replace(".", ",")} kWp`)}`;
    case "amount":
      return `das Angebot ist ${limitWords(condition.op, formatCents(condition.cents))}`;
    case "offerAnswered":
      return condition.is
        ? "das Angebot ist beantwortet"
        : "das Angebot ist noch nicht beantwortet";
    case "person":
      return `${somebody(condition.personId)} ist ${condition.is ? "" : "nicht "}dabei`;
    case "field": {
      const name = `„${names.field?.(condition.fieldId) ?? "Eigenes Feld"}“`;
      const value =
        names.fieldValue?.(condition.fieldId, condition.value) ??
        String(condition.value ?? "");
      switch (condition.op) {
        case "filled":
          return `${name} ist ausgefüllt`;
        case "empty":
          return `${name} ist leer`;
        case "is":
          return `${name} ist ${value}`;
        case "isNot":
          return `${name} ist nicht ${value}`;
        default:
          return `${name} ist ${limitWords(condition.op, value)}`;
      }
    }
  }
}

export function actionWords(action: RuleAction, names: RuleNames = {}): string {
  const somebody = (id: string) => names.person?.(id) ?? "eine Person";
  const receiver = (to: "customer" | "office" | "person", personId: string) =>
    to === "customer"
      ? "den Kunden"
      : to === "office"
        ? "das Büro"
        : somebody(personId);
  switch (action.kind) {
    case "mail":
      return `E-Mail an ${receiver(action.to, action.personId)} senden: „${action.subject}“`;
    case "notify":
      return `${receiver(action.to, action.personId)} verständigen: „${action.text}“`;
    case "task":
      return `Aufgabe anlegen: „${action.title}“`;
    case "addPerson":
      return `${somebody(action.personId)} zum Projekt hinzufügen`;
    case "nextStep":
      return "das Projekt einen Schritt weiter setzen";
    case "setField":
      return `„${names.field?.(action.fieldId) ?? "Eigenes Feld"}“ ${
        action.value === null || action.value === ""
          ? "leeren"
          : `auf ${names.fieldValue?.(action.fieldId, action.value) ?? String(action.value)} setzen`
      }`;
    case "template":
      return `Schritte aus „${names.template?.(action.templateKey) ?? "einer Vorlage"}“ anlegen`;
  }
}

/** „Sofort bei „Neue Anfrage“, wenn …: Aufgabe anlegen …“ */
export const ruleWords = (rule: Rule, names: RuleNames = {}): string =>
  [
    triggerWords(rule.trigger),
    rule.conditions.length
      ? `, wenn ${rule.conditions.map((condition) => conditionWords(condition, names)).join(" und ")}`
      : "",
    ": ",
    rule.actions.map((action) => actionWords(action, names)).join(", dann ") ||
      "nichts",
    ".",
  ].join("");

/** Does anything of it reach customers without a person in between? */
export const mailsCustomers = (rule: Pick<Rule, "actions">): boolean =>
  rule.actions.some(
    (action) => action.kind === "mail" && action.to === "customer"
  );

export function ruleChanges(
  before: RuleSetup,
  after: RuleSetup
): NamedChange[] {
  const nameOf = (rule: Rule) => `Regel „${rule.name}“`;
  const without = ({ since: _since, isOn: _isOn, ...rule }: Rule) =>
    JSON.stringify(rule);
  const changes: NamedChange[] = [];
  for (const rule of after.rules) {
    const old = before.rules.find(({ id }) => id === rule.id);
    if (!old || without(old) !== without(rule)) {
      changes.push({
        key: nameOf(rule),
        before: old ? ruleWords(old) : null,
        after: ruleWords(rule),
      });
    }
    if ((old?.isOn ?? false) !== rule.isOn) {
      changes.push({
        key: `${nameOf(rule)}: eingeschaltet`,
        before: old?.isOn ?? false,
        after: rule.isOn,
      });
    }
  }
  for (const rule of before.rules) {
    if (!after.rules.some(({ id }) => id === rule.id)) {
      changes.push({ key: nameOf(rule), before: ruleWords(rule), after: null });
    }
  }
  return changes;
}

/** For the input of an amount. */
export const amountInput = (cents: number): string =>
  cents ? centsToInput(cents) : "";

// --- To start with -------------------------------------------------------

export const EMPTY_CONDITIONS: { [K in ConditionKind]: RuleCondition } = {
  source: { kind: "source", sources: [] },
  step: { kind: "step", is: true, title: "" },
  power: { kind: "power", op: "min", value: 0 },
  amount: { kind: "amount", op: "min", cents: 0 },
  offerAnswered: { kind: "offerAnswered", is: false },
  person: { kind: "person", is: true, personId: "" },
  field: { kind: "field", fieldId: "", op: "is", value: null },
};

export const EMPTY_ACTIONS: { [K in ActionKind]: RuleAction } = {
  mail: {
    kind: "mail",
    to: "office",
    personId: "",
    subject: "",
    body: "",
    confirmed: false,
  },
  notify: { kind: "notify", to: "office", personId: "", text: "" },
  task: { kind: "task", title: "", needsPhoto: false },
  addPerson: { kind: "addPerson", personId: "" },
  nextStep: { kind: "nextStep" },
  setField: { kind: "setField", fieldId: "", value: null },
  template: { kind: "template", templateKey: "" },
};

type Example = Pick<Rule, "name" | "trigger" | "conditions" | "actions">;

/** Ready-made rules to begin with; they start switched off. */
export const RULE_EXAMPLES: readonly Example[] = [
  {
    name: "Beim Kunden nachfragen",
    trigger: { kind: "after", event: "offerSent", days: 7 },
    conditions: [{ kind: "offerAnswered", is: false }],
    actions: [
      {
        kind: "notify",
        to: "office",
        personId: "",
        text: "Noch keine Antwort auf das Angebot: {{projekt.name}}",
      },
    ],
  },
  {
    name: "Neue Anfrage durchsehen",
    trigger: { kind: "event", event: "submitCreated" },
    conditions: [],
    actions: [{ kind: "task", title: "Angaben durchsehen", needsPhoto: false }],
  },
  {
    name: "Nach dem Abschluss danken",
    trigger: { kind: "after", event: "projectClosed", days: 3 },
    conditions: [],
    actions: [
      {
        kind: "mail",
        to: "customer",
        personId: "",
        subject: "Danke für Ihren Auftrag",
        body: "Hallo {{kunde.name}},\n\nvielen Dank für Ihr Vertrauen. Wenn Ihnen etwas auffällt, antworten Sie einfach auf diese E-Mail.\n\n{{firma.name}}",
        confirmed: false,
      },
    ],
  },
  {
    name: "Offene Projekte am Montag",
    trigger: { kind: "weekly", weekday: 1, each: "company" },
    conditions: [],
    actions: [
      {
        kind: "notify",
        to: "office",
        personId: "",
        text: "Montag: bitte die offenen Projekte durchgehen",
      },
    ],
  },
];

export const newRule = (id: string, example?: Example): Rule => ({
  id,
  name: example?.name ?? "",
  isOn: false,
  trigger: example?.trigger ?? { kind: "event", event: "submitCreated" },
  conditions: example?.conditions ?? [],
  actions: example?.actions ?? [],
  since: null,
});
