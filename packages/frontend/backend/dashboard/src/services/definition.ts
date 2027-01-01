/**
 * „Leistungen“: what a company offers, and everything that belongs to it:
 * the questionnaire, the steps, what is needed from whom, the unit, the time
 * it takes and the texts for customers. Pure, for server and browser.
 *
 * Stored like every other part a company sets up (builder/setupParts.ts), so
 * there is a „Verlauf“, and it goes along in the package.
 */
import {
  readValueCondition,
  type ValueCondition,
} from "../builder/valueConditions";
import {
  CORE_FIELD_KEYS,
  type CoreField,
  coreField,
} from "../forms/coreFields";
import { type FormIcon, isFormIcon } from "../forms/icons";
import { asWritten, type Translate } from "../language/translate";
import type { NamedChange } from "../platform/features";
import { isObject, readNumber, readText } from "../platform/inputs";
import { CAPABILITY_KEY_RE } from "../scheduling/capabilities";
import { STEP_PHASES } from "../templates/stepTexts";

export const SERVICE_LIMITS = {
  services: 30,
  requirements: 40,
  templates: 10,
  capabilities: 30,
  name: 60,
  title: 150,
  text: 300,
  long: 500,
  unit: 30,
} as const;

// --- What is needed ------------------------------------------------------

export const REQUIREMENT_KINDS = {
  photo: "Foto",
  document: "Dokument",
  answer: "Antwort",
} as const;
export type RequirementKind = keyof typeof REQUIREMENT_KINDS;

export const REQUIRED_FROM = {
  customer: "Kunde",
  crew: "Montageteam",
  office: "Büro",
} as const;
export type RequiredFrom = keyof typeof REQUIRED_FROM;

export interface ServiceRequirement {
  /** Stays the same when it is renamed. */
  id: string;
  kind: RequirementKind;
  title: string;
  /** „So sieht ein gutes Foto aus“ */
  hint: string;
  /** Address of the example picture (services/picture.ts); "" = none. */
  picture: string;
  isRequired: boolean;
  from: RequiredFrom;
  /** Needed until this part of the work is over (STEP_PHASES). */
  phase: number;
  /** Title of the step it is needed for; "" = the part counts. */
  step: string;
  /** Null: always. */
  when: ValueCondition | null;
}

// --- The size of a job ---------------------------------------------------

/** Where the number of the „Kennzahl“ comes from. */
export const MEASURE_SOURCES = {
  none: "Noch offen",
  core: "Angabe im Fragebogen",
  answer: "Antwort auf eine Frage",
  field: "Eigenes Feld",
} as const;
export type MeasureSource = keyof typeof MEASURE_SOURCES;

export interface ServiceMeasure {
  /** „Leistung“ */
  label: string;
  /** „kWp“ */
  unit: string;
  from: MeasureSource;
  /** The core field, the question or the own field. */
  key: string;
}

/** Core fields that are a number. */
export const MEASURE_CORE_FIELDS: readonly CoreField[] = CORE_FIELD_KEYS.filter(
  (key) => coreField(key).kinds.includes("number")
);

/**
 * What the calendar and the Kalkulation reckon with. Without hours a
 * Photovoltaik service goes by the rules of the Montagekalender (kWp).
 */
export interface ServiceDuration {
  /** Hours for every job, whatever its size. */
  baseHours: number;
  hoursPerUnit: number;
  people: number;
}

// --- The service ---------------------------------------------------------

export interface ServiceQuestionnaire {
  /** One of the company; "" = none yet. */
  formId: string;
  /** What to start with (services/shipped.ts); "" = empty. */
  starter: string;
}

export interface ServiceTemplate {
  /** Key of the Vorlage; "" = the standard one. */
  key: string;
  when: ValueCondition | null;
}

/** What customers read while the project is in this part of the work. */
export interface PhaseText {
  /** What happens now; "" = the general sentence. */
  meaning: string;
  /** „Muss ich etwas tun?“; "" = the general sentence. */
  customer: string;
}

export interface Service {
  /** Never changes: projects, rules and conditions know it by this. */
  key: string;
  name: string;
  description: string;
  icon: FormIcon;
  isOn: boolean;
  /** „Entwurf, bitte prüfen“, until somebody has looked at it. */
  isDraft: boolean;
  /** Which of the shipped ones it was made from; "" = none. */
  origin: string;
  questionnaire: ServiceQuestionnaire;
  /** All whose condition holds count together. Never empty. */
  templates: ServiceTemplate[];
  requirements: ServiceRequirement[];
  measure: ServiceMeasure;
  duration: ServiceDuration;
  /** What the team has to be able to do (scheduling/capabilities.ts). */
  capabilities: string[];
  /** One for each of STEP_PHASES. */
  phaseTexts: PhaseText[];
}

export interface ServiceSetup {
  /** In the order they are shown. */
  services: Service[];
}

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const TEMPLATE_KEY = /^[a-z0-9-]{1,80}$/;
/** An own one, see the route of the pictures. */
export const PICTURE_ID = /^[a-f0-9]{24}$/;

export const isServiceKey = (value: unknown): value is string =>
  typeof value === "string" && KEY.test(value);

const line = (value: unknown, max: number): string =>
  readText(value).replace(/\s+/g, " ").slice(0, max);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const oneOf = <T extends string>(
  value: unknown,
  options: Readonly<Record<T, unknown>>,
  standard: T
): T =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(options, value)
    ? (value as T)
    : standard;
const amount = (value: unknown, max: number): number =>
  Math.min(max, Math.max(0, Math.round((readNumber(value) ?? 0) * 100) / 100));

export const EMPTY_PHASE_TEXTS: readonly PhaseText[] = STEP_PHASES.map(() => ({
  meaning: "",
  customer: "",
}));

export const emptyService = (key: string, name: string): Service => ({
  key,
  name,
  description: "",
  icon: "werkzeug",
  isOn: false,
  isDraft: false,
  origin: "",
  questionnaire: { formId: "", starter: "" },
  templates: [{ key: "", when: null }],
  requirements: [],
  measure: { label: "", unit: "", from: "none", key: "" },
  duration: { baseHours: 0, hoursPerUnit: 0, people: 2 },
  capabilities: [],
  phaseTexts: EMPTY_PHASE_TEXTS.map((text) => ({ ...text })),
});

/** "Wärmepumpe & Klima" → "waermepumpe-klima", free among `taken`. */
export function serviceKeyFor(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 34)
      .replace(/-+$/, "") || "leistung";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
  return key;
}

function readRequirement(
  value: unknown,
  taken: Set<string>
): ServiceRequirement | null {
  if (!isObject(value)) return null;
  const title = line(value.title, SERVICE_LIMITS.title);
  if (!title) return null;
  const wanted = readText(value.id);
  let id = KEY.test(wanted) ? wanted : serviceKeyFor(title, []);
  for (let n = 2; taken.has(id); n++) id = `${id.slice(0, 34)}-${n}`;
  taken.add(id);
  const phase = readNumber(value.phase);
  const picture = readText(value.picture);
  return {
    id,
    kind: oneOf(value.kind, REQUIREMENT_KINDS, "photo"),
    title,
    hint: readText(value.hint).slice(0, SERVICE_LIMITS.long),
    picture: PICTURE_ID.test(picture) ? picture : "",
    isRequired: value.isRequired === true,
    from: oneOf(value.from, REQUIRED_FROM, "customer"),
    phase:
      phase !== null && Number.isInteger(phase) && STEP_PHASES[phase]
        ? phase
        : 0,
    step: line(value.step, SERVICE_LIMITS.text),
    when: readValueCondition(value.when),
  };
}

function readTemplates(value: unknown): ServiceTemplate[] {
  const seen = new Set<string>();
  const templates = list(value)
    .filter(isObject)
    .flatMap((template): ServiceTemplate[] => {
      const key = readText(template.key);
      if ((key && !TEMPLATE_KEY.test(key)) || seen.has(key)) return [];
      seen.add(key);
      return [{ key, when: readValueCondition(template.when) }];
    })
    .slice(0, SERVICE_LIMITS.templates);
  return templates.length ? templates : [{ key: "", when: null }];
}

function readMeasure(value: unknown): ServiceMeasure {
  const input = isObject(value) ? value : {};
  const from = oneOf<MeasureSource>(input.from, MEASURE_SOURCES, "none");
  const key = readText(input.key).slice(0, 80);
  const isKnown =
    from === "core" ? MEASURE_CORE_FIELDS.includes(key as CoreField) : !!key;
  return {
    label: line(input.label, SERVICE_LIMITS.name),
    unit: line(input.unit, SERVICE_LIMITS.unit),
    from: isKnown ? from : "none",
    key: isKnown && from !== "none" ? key : "",
  };
}

/** Null: nothing that could be a service. */
export function readService(value: unknown): Service | null {
  if (!isObject(value) || !isServiceKey(value.key)) return null;
  const name = line(value.name, SERVICE_LIMITS.name);
  if (!name) return null;
  const questionnaire = isObject(value.questionnaire)
    ? value.questionnaire
    : {};
  const duration = isObject(value.duration) ? value.duration : {};
  const formId = readText(questionnaire.formId);
  const texts = list(value.phaseTexts);
  const ids = new Set<string>();
  return {
    key: value.key,
    name,
    description: line(value.description, SERVICE_LIMITS.text),
    icon: isFormIcon(value.icon) ? value.icon : "werkzeug",
    isOn: value.isOn === true,
    isDraft: value.isDraft === true,
    origin: isServiceKey(value.origin) ? value.origin : "",
    questionnaire: {
      formId: /^[a-f0-9]{24}$/i.test(formId) ? formId : "",
      starter: isServiceKey(questionnaire.starter) ? questionnaire.starter : "",
    },
    templates: readTemplates(value.templates),
    requirements: list(value.requirements)
      .slice(0, SERVICE_LIMITS.requirements)
      .map((entry) => readRequirement(entry, ids))
      .filter((entry): entry is ServiceRequirement => entry !== null),
    measure: readMeasure(value.measure),
    duration: {
      baseHours: amount(duration.baseHours, 1000),
      hoursPerUnit: amount(duration.hoursPerUnit, 1000),
      people: Math.max(1, Math.round(amount(duration.people ?? 2, 50))),
    },
    capabilities: Array.from(
      new Set(
        list(value.capabilities).filter(
          (key): key is string =>
            typeof key === "string" && CAPABILITY_KEY_RE.test(key)
        )
      )
    ).slice(0, SERVICE_LIMITS.capabilities),
    phaseTexts: STEP_PHASES.map((_, index) => {
      const text = isObject(texts[index]) ? texts[index] : {};
      return {
        meaning: line(text.meaning, SERVICE_LIMITS.long),
        customer: line(text.customer, SERVICE_LIMITS.long),
      };
    }),
  };
}

/** Each key once; what cannot be read is left out. */
export function readServices(value: unknown): Service[] {
  const keys = new Set<string>();
  return list(value)
    .map(readService)
    .filter((service): service is Service => {
      if (!service || keys.has(service.key)) return false;
      keys.add(service.key);
      return true;
    })
    .slice(0, SERVICE_LIMITS.services);
}

/** Strict: says what is missing, by „<service>.<field>“. */
export function parseServiceSetup(
  body: unknown
): { value: ServiceSetup } | { errors: Record<string, string> } {
  const sent = isObject(body) ? body.services : null;
  if (!Array.isArray(sent)) {
    return { errors: { services: "Bitte die Eingaben prüfen." } };
  }
  if (sent.length > SERVICE_LIMITS.services) {
    return {
      errors: {
        services: `Höchstens ${SERVICE_LIMITS.services} Leistungen.`,
      },
    };
  }
  const errors: Record<string, string> = {};
  const names = new Set<string>();
  const keys = new Set<string>();
  for (const value of sent) {
    if (!isObject(value) || !isServiceKey(value.key) || keys.has(value.key)) {
      return { errors: { services: "Bitte die Seite neu laden." } };
    }
    const { key } = value;
    keys.add(key);
    const name = line(value.name, SERVICE_LIMITS.name + 1);
    if (!name) errors[`${key}.name`] = "Die Leistung braucht einen Namen.";
    else if (name.length > SERVICE_LIMITS.name) {
      errors[`${key}.name`] = `Höchstens ${SERVICE_LIMITS.name} Zeichen.`;
    } else if (names.has(name.toLowerCase())) {
      errors[`${key}.name`] = "Diesen Namen gibt es schon.";
    }
    names.add(name.toLowerCase());
    const requirements = list(value.requirements);
    if (requirements.length > SERVICE_LIMITS.requirements) {
      errors[`${key}.requirements`] =
        `Höchstens ${SERVICE_LIMITS.requirements} Anforderungen.`;
    }
    for (const entry of requirements) {
      if (!isObject(entry)) continue;
      if (!readText(entry.title)) {
        errors[`${key}.requirements`] =
          "Eine Anforderung hat noch keinen Namen.";
      } else if (isObject(entry.when) && !readValueCondition(entry.when)) {
        errors[`${key}.requirements`] =
          `„${readText(entry.title)}“: Bitte bei der Bedingung Feld und Wert wählen.`;
      }
    }
    if (
      list(value.templates).some(
        (entry) =>
          isObject(entry) &&
          isObject(entry.when) &&
          !readValueCondition(entry.when)
      )
    ) {
      errors[`${key}.templates`] =
        "Bitte bei der Bedingung Feld und Wert wählen.";
    }
    const measure = isObject(value.measure) ? value.measure : {};
    if (readText(measure.unit) && !readText(measure.label)) {
      errors[`${key}.measure`] = "Die Kennzahl braucht einen Namen.";
    }
  }
  return Object.keys(errors).length
    ? { errors }
    : { value: { services: readServices(sent) } };
}

// --- What changed --------------------------------------------------------

const yesNo = (value: boolean) => (value ? "ja" : "nein");

const requirementLine = (entry: ServiceRequirement, t: Translate): string =>
  [
    `${t(REQUIREMENT_KINDS[entry.kind])}: ${entry.title}`,
    t(REQUIRED_FROM[entry.from]),
    t(entry.step || STEP_PHASES[entry.phase]),
    ...(entry.isRequired ? [t("Pflicht")] : []),
    ...(entry.when ? [entry.when.words] : []),
  ].join(", ");

/** For the Änderungsprotokoll and „Verlauf“. */
export function serviceChanges(
  before: ServiceSetup,
  after: ServiceSetup,
  _roles: unknown,
  t: Translate = asWritten
): NamedChange[] {
  const changes: NamedChange[] = [];
  const words = (value: string | readonly string[] | null) =>
    (typeof value === "string" ? value : (value ?? []).join("; ")) || null;
  const add = (
    key: string,
    old: string | readonly string[] | null,
    next: string | readonly string[] | null
  ) => {
    const [was, is] = [words(old), words(next)];
    if (was !== is) changes.push({ key, before: was, after: is });
  };
  for (const service of after.services) {
    const old = before.services.find(({ key }) => key === service.key);
    const { name } = service;
    if (!old) {
      add(name, null, t("neu angelegt"));
      continue;
    }
    const part = (
      label: string,
      read: (from: Service) => string | readonly string[] | null
    ) => add(`${name}: ${t(label)}`, read(old), read(service));
    part("Name", (from) => from.name);
    part("Beschreibung", (from) => from.description);
    part("Symbol", (from) => from.icon);
    part("Eingeschaltet", (from) => t(yesNo(from.isOn)));
    part("Entwurf", (from) => t(yesNo(from.isDraft)));
    part("Fragebogen", (from) => from.questionnaire.formId || null);
    part("Schritte", (from) =>
      from.templates.map(({ key, when }) =>
        [key || t("Standard"), ...(when ? [when.words] : [])].join(", ")
      )
    );
    part("Anforderungen", (from) =>
      from.requirements.map((entry) => requirementLine(entry, t))
    );
    // Said nowhere else, and only this could have changed then.
    const details = (from: Service) =>
      from.requirements.map(({ hint, picture }) => [hint, picture]);
    if (
      JSON.stringify(details(old)) !== JSON.stringify(details(service)) &&
      JSON.stringify(
        old.requirements.map((entry) => requirementLine(entry, t))
      ) ===
        JSON.stringify(
          service.requirements.map((entry) => requirementLine(entry, t))
        )
    ) {
      changes.push({
        key: `${name}: ${t("Hinweise und Beispielbilder")}`,
        before: null,
        after: t("geändert"),
      });
    }
    part("Kennzahl", ({ measure }) =>
      [measure.label, measure.unit, measure.key].filter(Boolean).join(", ")
    );
    part(
      "Dauer",
      ({ duration }) =>
        `${duration.baseHours} + ${duration.hoursPerUnit}, ${duration.people}`
    );
    part("Fähigkeiten", (from) => from.capabilities);
    part("Texte für Kunden", (from) =>
      from.phaseTexts.flatMap(({ meaning, customer }) =>
        [meaning, customer].filter(Boolean)
      )
    );
  }
  for (const { key, name } of before.services) {
    if (!after.services.some((service) => service.key === key)) {
      add(name, t("vorhanden"), t("gelöscht"));
    }
  }
  const order = ({ services }: ServiceSetup, other: ServiceSetup) =>
    services
      .filter(({ key }) => other.services.some((entry) => entry.key === key))
      .map(({ key }) => key);
  if (
    JSON.stringify(order(before, after)) !==
    JSON.stringify(order(after, before))
  ) {
    add(
      t("Reihenfolge"),
      before.services.map(({ name }) => name),
      after.services.map(({ name }) => name)
    );
  }
  return changes;
}
