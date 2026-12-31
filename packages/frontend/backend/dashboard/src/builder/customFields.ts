/**
 * „Eigene Felder“: what a company adds to projects, steps, tasks and
 * contacts, and whether a value fits. Pure, for the server and the browser.
 *
 * The values are kept in one place (`CustomValues`, customValueStore.ts) and
 * always go through `readValue` or `parseValues` here, so nothing depends on
 * how a field was described when a value was written.
 */
import type { NamedChange } from "../platform/features";
import {
  formatDay,
  isDayKey,
  isObject,
  isWebAddress,
  readNumber,
  readText,
  webHref,
} from "../platform/inputs";
import type { OrderRole } from "../auth/access";
import { asWritten, type Translate } from "../language/translate";

export const FIELD_TARGETS = {
  project: "Projekt",
  step: "Schritt",
  task: "Aufgabe",
  contact: "Kontakt",
} as const;
export type FieldTarget = keyof typeof FIELD_TARGETS;

export const FIELD_TYPES = {
  text: "Text",
  longText: "Langer Text",
  number: "Zahl",
  date: "Datum",
  yesNo: "Ja oder nein",
  choice: "Auswahl",
  choices: "Mehrere aus einer Liste",
  link: "Link",
  file: "Datei",
} as const;
export type FieldType = keyof typeof FIELD_TYPES;

/** Administrators always see and change everything. */
export const FIELD_PEOPLE = {
  office: "Büro",
  crew: "Montageteam",
  customer: "Kunden",
} as const;
export type FieldPerson = keyof typeof FIELD_PEOPLE;
export type FieldViewer = FieldPerson | "admin";

export interface FieldOption {
  id: string;
  label: string;
  /** Taken away; still names values from before. */
  isRetired: boolean;
}

export interface CustomField {
  id: string;
  target: FieldTarget;
  type: FieldType;
  label: string;
  help: string;
  required: boolean;
  /** Heading it stands under; "" is „Weitere Angaben“. */
  group: string;
  /** Behind a number: „kWp“. */
  unit: string;
  /** For `choice` and `choices`. */
  options: FieldOption[];
  seenBy: FieldPerson[];
  /** Only people who see it. */
  changedBy: FieldPerson[];
  /** Only of a project: on its card, as a filter, in the search. */
  onCard: boolean;
  inFilter: boolean;
  inSearch: boolean;
  /** Deleted; its values stay until it is removed for good. */
  isRetired: boolean;
}

/** In the order they are shown. */
export interface FieldSetup {
  fields: CustomField[];
}

export const FIELD_LIMITS = {
  fields: 100,
  label: 80,
  help: 300,
  group: 60,
  unit: 12,
  options: 50,
  option: 80,
  text: 300,
  longText: 5000,
  link: 1000,
  files: 10,
} as const;

export const NO_GROUP = "Weitere Angaben";

/** Files belong to a project; a contact has none. */
const TYPES_OF: Record<FieldTarget, readonly FieldType[]> = {
  project: Object.keys(FIELD_TYPES) as FieldType[],
  step: Object.keys(FIELD_TYPES) as FieldType[],
  task: Object.keys(FIELD_TYPES) as FieldType[],
  contact: (Object.keys(FIELD_TYPES) as FieldType[]).filter(
    (type) => type !== "file"
  ),
};
export const fieldTypesOf = (target: FieldTarget): readonly FieldType[] =>
  TYPES_OF[target];

/** Can be offered as a filter: a small number of different values. */
export const isFilterType = (type: FieldType): boolean =>
  type === "choice" || type === "choices" || type === "yesNo";
export const isSearchType = (type: FieldType): boolean =>
  type === "text" ||
  type === "longText" ||
  type === "number" ||
  type === "link" ||
  type === "choice" ||
  type === "choices";

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const isKeyOf = <T extends object>(object: T, key: unknown): key is keyof T =>
  typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);

const peopleIn = (value: unknown): FieldPerson[] =>
  (Object.keys(FIELD_PEOPLE) as FieldPerson[]).filter(
    (person) => Array.isArray(value) && value.includes(person)
  );

/** One field as stored or sent; null if it makes no sense at all. */
function readField(value: unknown): CustomField | null {
  if (!isObject(value)) return null;
  const { id, target, type } = value;
  if (typeof id !== "string" || !ID.test(id)) return null;
  if (!isKeyOf(FIELD_TARGETS, target) || !isKeyOf(FIELD_TYPES, type)) {
    return null;
  }
  if (!TYPES_OF[target].includes(type)) return null;
  const hasOptions = type === "choice" || type === "choices";
  const optionIds = new Set<string>();
  const options = (
    hasOptions && Array.isArray(value.options) ? value.options : []
  ).flatMap((option): FieldOption[] => {
    if (!isObject(option) || typeof option.id !== "string") return [];
    const label = readText(option.label);
    if (!ID.test(option.id) || optionIds.has(option.id) || !label) return [];
    optionIds.add(option.id);
    return [{ id: option.id, label, isRetired: option.isRetired === true }];
  });
  const seenBy = peopleIn(value.seenBy);
  const isProject = target === "project";
  return {
    id,
    target,
    type,
    label: readText(value.label),
    help: readText(value.help),
    required: value.required === true,
    group: readText(value.group),
    unit: type === "number" ? readText(value.unit) : "",
    options,
    seenBy,
    changedBy: peopleIn(value.changedBy).filter((person) =>
      seenBy.includes(person)
    ),
    onCard: isProject && value.onCard === true && type !== "file",
    inFilter: isProject && value.inFilter === true && isFilterType(type),
    inSearch: isProject && value.inSearch === true && isSearchType(type),
    isRetired: value.isRetired === true,
  };
}

export function readFieldSetup(stored: unknown): FieldSetup {
  const list =
    isObject(stored) && Array.isArray(stored.fields) ? stored.fields : [];
  const ids = new Set<string>();
  return {
    fields: list.flatMap((entry) => {
      const field = readField(entry);
      if (!field || !field.label || ids.has(field.id)) return [];
      ids.add(field.id);
      return [field];
    }),
  };
}

/** Errors by „<id>“ or „<id>.<what>“. */
export function parseFieldSetup(
  body: unknown
): { value: FieldSetup } | { errors: Record<string, string> } {
  const list =
    isObject(body) && Array.isArray(body.fields) ? body.fields : null;
  if (!list) return { errors: { fields: "Bitte die Eingaben prüfen." } };
  const errors: Record<string, string> = {};
  const fields: CustomField[] = [];
  const names = new Set<string>();
  const ids = new Set<string>();
  if (list.length > FIELD_LIMITS.fields) {
    errors.fields = `Höchstens ${FIELD_LIMITS.fields} Felder.`;
  }
  list.forEach((entry, index) => {
    const field = readField(entry);
    if (!field || ids.has(field.id)) {
      errors.fields = `Feld ${index + 1} passt nicht. Bitte neu anlegen.`;
      return;
    }
    ids.add(field.id);
    const tooLong = (name: "label" | "help" | "group" | "unit") => {
      if (field[name].length > FIELD_LIMITS[name]) {
        errors[`${field.id}.${name}`] =
          `Bitte höchstens ${FIELD_LIMITS[name]} Zeichen.`;
      }
    };
    if (!field.label) {
      errors[`${field.id}.label`] = "Bitte einen Namen eintragen.";
    }
    (["label", "help", "group", "unit"] as const).forEach(tooLong);
    const name = `${field.target}:${field.label.toLowerCase()}`;
    if (field.label && !field.isRetired) {
      if (names.has(name)) {
        errors[`${field.id}.label`] = "Diesen Namen gibt es schon.";
      }
      names.add(name);
    }
    if (field.type === "choice" || field.type === "choices") {
      const open = field.options.filter(({ isRetired }) => !isRetired);
      if (!open.length) {
        errors[`${field.id}.options`] = "Bitte mindestens eine Auswahl.";
      } else if (field.options.length > FIELD_LIMITS.options) {
        errors[`${field.id}.options`] =
          `Höchstens ${FIELD_LIMITS.options} Möglichkeiten.`;
      } else if (
        field.options.some(({ label }) => label.length > FIELD_LIMITS.option)
      ) {
        errors[`${field.id}.options`] =
          `Eine Auswahl ist zu lang, höchstens ${FIELD_LIMITS.option} Zeichen.`;
      }
    }
    fields.push(field);
  });
  return Object.keys(errors).length ? { errors } : { value: { fields } };
}

/** The type of a field stays, or its values would no longer fit. */
export function typeErrors(
  before: FieldSetup,
  after: FieldSetup
): Record<string, string> | null {
  const errors: Record<string, string> = {};
  for (const field of after.fields) {
    const old = before.fields.find(({ id }) => id === field.id);
    if (old && (old.type !== field.type || old.target !== field.target)) {
      errors[`${field.id}.type`] =
        "Die Art eines Feldes bleibt. Legen Sie bitte ein neues an.";
    }
  }
  return Object.keys(errors).length ? errors : null;
}

/** Fields that are gone for good; their values go too. */
export const removedFields = (before: FieldSetup, after: FieldSetup) =>
  before.fields.filter(
    ({ id }) => !after.fields.some((field) => field.id === id)
  );

// --- Values --------------------------------------------------------------

export interface FileValue {
  name: string;
  filePath: string;
}
export type FieldValue = string | number | boolean | string[] | FileValue[];
export type FieldValues = Record<string, FieldValue>;

/** A value as stored; null if there is none or it does not fit any more. */
export function readValue(
  field: CustomField,
  value: unknown
): FieldValue | null {
  const has = (id: unknown) => field.options.some((option) => option.id === id);
  switch (field.type) {
    case "text":
    case "longText":
    case "link":
      return typeof value === "string" && value ? value : null;
    case "date":
      return isDayKey(value) ? value : null;
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    case "yesNo":
      return typeof value === "boolean" ? value : null;
    case "choice":
      return has(value) ? (value as string) : null;
    case "choices": {
      const chosen = Array.isArray(value) ? value.filter(has) : [];
      return chosen.length ? (chosen as string[]) : null;
    }
    case "file": {
      const files = (Array.isArray(value) ? value : []).flatMap((file) =>
        isObject(file) && readText(file.name) && readText(file.filePath)
          ? [{ name: readText(file.name), filePath: readText(file.filePath) }]
          : []
      );
      return files.length ? files : null;
    }
  }
}

type Parsed = { value: FieldValue | null } | { error: string };

/** What somebody typed. Null: nothing there, so the value goes. */
function parseValue(
  field: CustomField,
  input: unknown,
  isOwnFile: (filePath: string) => boolean
): Parsed {
  const text = readText(input);
  const limited = (max: number): Parsed =>
    text.length > max
      ? { error: `Bitte höchstens ${max} Zeichen.` }
      : { value: text || null };
  const isEmpty =
    input === null ||
    input === undefined ||
    input === "" ||
    (Array.isArray(input) && !input.length);
  if (isEmpty) return { value: null };
  switch (field.type) {
    case "text":
      return limited(FIELD_LIMITS.text);
    case "longText":
      return limited(FIELD_LIMITS.longText);
    case "link":
      if (!text) return { value: null };
      return isWebAddress(text)
        ? limited(FIELD_LIMITS.link)
        : { error: "Bitte eine Internet-Adresse eintragen." };
    case "date":
      return isDayKey(input)
        ? { value: input }
        : { error: "Bitte ein Datum wählen." };
    case "number": {
      const number = readNumber(input);
      return number === null || Math.abs(number) > 1e12
        ? { error: "Bitte eine Zahl eintragen, zum Beispiel 12,5." }
        : { value: number };
    }
    case "yesNo":
      return typeof input === "boolean"
        ? { value: input }
        : { error: "Bitte ja oder nein wählen." };
    case "choice":
    case "choices": {
      const chosen: unknown[] =
        field.type === "choice" ? [input] : [input].flat();
      const known = field.options.map(({ id }) => id);
      if (!chosen.every((id) => known.includes(id as string))) {
        return { error: "Bitte etwas aus der Liste wählen." };
      }
      return {
        value:
          field.type === "choice"
            ? (input as string)
            : known.filter((id) => chosen.includes(id)),
      };
    }
    case "file": {
      const files = readValue(field, input) as FileValue[] | null;
      if (!files || files.length !== (input as unknown[]).length) {
        return { error: "Bitte die Datei noch einmal hochladen." };
      }
      if (files.length > FIELD_LIMITS.files) {
        return { error: `Höchstens ${FIELD_LIMITS.files} Dateien.` };
      }
      return files.every(({ filePath }) => isOwnFile(filePath))
        ? { value: files }
        : { error: "Bitte die Datei noch einmal hochladen." };
    }
  }
}

/**
 * Checks what was sent for some fields. Only fields this person may change
 * count; others are refused, not ignored.
 */
export function parseValues(
  fields: readonly CustomField[],
  person: FieldViewer,
  input: unknown,
  isOwnFile: (filePath: string) => boolean = () => false
):
  | { values: Record<string, FieldValue | null> }
  | { errors: Record<string, string> } {
  const sent = isObject(input) ? input : {};
  const errors: Record<string, string> = {};
  const values: Record<string, FieldValue | null> = {};
  for (const [id, value] of Object.entries(sent)) {
    const field = fields.find((entry) => entry.id === id);
    if (!field || !mayChangeField(field, person)) {
      errors[id] = "Dieses Feld können Sie nicht ändern.";
      continue;
    }
    const parsed = parseValue(field, value, isOwnFile);
    if ("error" in parsed) errors[id] = parsed.error;
    else if (parsed.value === null && field.required) {
      errors[id] = "Bitte ausfüllen.";
    } else values[id] = parsed.value;
  }
  return Object.keys(errors).length ? { errors } : { values };
}

/** On whose side somebody is. Guests see what customers see. */
export const fieldPerson = (role: OrderRole, isAdmin: boolean): FieldViewer =>
  isAdmin ? "admin" : role === "guest" ? "customer" : role;

export const maySeeField = (field: CustomField, person: FieldViewer): boolean =>
  !field.isRetired && (person === "admin" || field.seenBy.includes(person));

export const mayChangeField = (
  field: CustomField,
  person: FieldViewer
): boolean =>
  maySeeField(field, person) &&
  (person === "admin" || field.changedBy.includes(person));

/** The fields of a kind that this person sees. */
export const fieldsFor = (
  setup: FieldSetup,
  target: FieldTarget,
  person: FieldViewer
): CustomField[] =>
  setup.fields.filter(
    (field) => field.target === target && maySeeField(field, person)
  );

/** Fields under their headings, in the order of their first field. */
export function groupedFields<T extends { group: string }>(
  fields: readonly T[],
  t: Translate = asWritten
): { title: string; fields: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const field of fields) {
    const title = field.group || t(NO_GROUP);
    groups.set(title, [...(groups.get(title) ?? []), field]);
  }
  return Array.from(groups, ([title, entries]) => ({ title, fields: entries }));
}

const number = new Intl.NumberFormat("de-AT", { maximumFractionDigits: 6 });

/** A value ready to read; "" without one. Links and files as their names. */
export function valueText(
  field: CustomField,
  value: unknown,
  t: Translate = asWritten
): string {
  const read = readValue(field, value);
  if (read === null) return "";
  const labelOf = (id: string) =>
    field.options.find((option) => option.id === id)?.label ?? "";
  switch (field.type) {
    case "number":
      return [number.format(read as number), field.unit]
        .filter(Boolean)
        .join(" ");
    case "date":
      return formatDay(read as string);
    case "yesNo":
      return t(read ? "Ja" : "Nein");
    case "choice":
      return labelOf(read as string);
    case "choices":
      return (read as string[]).map(labelOf).join(", ");
    case "file":
      return (read as FileValue[]).map(({ name }) => name).join(", ");
    default:
      return read as string;
  }
}

/** Address of a link field; only web addresses. */
export const linkHref = (value: string): string | null =>
  isWebAddress(value) ? webHref(value) : null;

/** What the list of all projects needs, ready to read. */
export interface ListFields {
  card: { label: string; text: string }[];
  filter: { id: string; group: string; label: string }[];
  search: string;
}

export function listFieldsOf(
  fields: readonly CustomField[],
  values: Readonly<Record<string, unknown>>
): ListFields | null {
  const card: ListFields["card"] = [];
  const filter: ListFields["filter"] = [];
  const search: string[] = [];
  for (const field of fields) {
    const text = valueText(field, values[field.id]);
    if (!text) continue;
    if (field.onCard) card.push({ label: field.label, text });
    if (field.inSearch) search.push(text);
    if (field.inFilter) {
      const labels =
        field.type === "choices"
          ? (readValue(field, values[field.id]) as string[]).map(
              (id) =>
                field.options.find((option) => option.id === id)?.label ?? ""
            )
          : [text];
      for (const label of labels) {
        filter.push({
          id: JSON.stringify([field.id, label]),
          group: field.label,
          label,
        });
      }
    }
  }
  return card.length || filter.length || search.length
    ? { card, filter, search: search.join(" ") }
    : null;
}

// --- In words ------------------------------------------------------------

const describe = (
  field: CustomField | undefined,
  t: Translate
): string | null => {
  if (!field) return null;
  if (field.isRetired) return t("gelöscht, die Werte bleiben");
  const people = (list: readonly FieldPerson[]) =>
    list.length
      ? list.map((person) => t(FIELD_PEOPLE[person])).join(", ")
      : t("nur Administratoren");
  return [
    `${t(FIELD_TARGETS[field.target])}, ${t(FIELD_TYPES[field.type])}`,
    field.group && t(`unter „${field.group}“`),
    field.required && t("Pflicht"),
    field.unit && `in ${field.unit}`,
    field.help && t(`Hilfe: ${field.help}`),
    field.options.length > 0 &&
      t(
        `Auswahl: ${field.options
          .filter(({ isRetired }) => !isRetired)
          .map(({ label }) => label)
          .join(", ")}`
      ),
    t(`sichtbar: ${people(field.seenBy)}`),
    t(`änderbar: ${people(field.changedBy)}`),
    [
      field.onCard && t("auf der Karte"),
      field.inFilter && t("als Filter"),
      field.inSearch && t("in der Suche"),
    ]
      .filter(Boolean)
      .join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
};

export function fieldChanges(
  before: FieldSetup,
  after: FieldSetup,
  t: Translate = asWritten
): NamedChange[] {
  const changes: NamedChange[] = [];
  for (const field of after.fields) {
    const old = before.fields.find(({ id }) => id === field.id);
    if (old && old.label !== field.label) {
      changes.push({ key: "Name", before: old.label, after: field.label });
    }
    const [was, is] = [describe(old, t), describe(field, t)];
    if (was !== is) changes.push({ key: field.label, before: was, after: is });
  }
  for (const field of removedFields(before, after)) {
    changes.push({
      key: field.label,
      before: describe(field, t),
      after: t("endgültig entfernt, mit allen Werten"),
    });
  }
  const order = (setup: FieldSetup, others: FieldSetup) =>
    setup.fields
      .filter(({ id }) => others.fields.some((field) => field.id === id))
      .map(({ label, id }) => ({ label, id }));
  const [was, is] = [order(before, after), order(after, before)];
  if (was.map(({ id }) => id).join() !== is.map(({ id }) => id).join()) {
    changes.push({
      key: "Reihenfolge",
      before: was.map(({ label }) => label).join(", "),
      after: is.map(({ label }) => label).join(", "),
    });
  }
  return changes;
}
