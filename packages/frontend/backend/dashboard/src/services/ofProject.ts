/**
 * The services of one project, and what follows from them: what is needed,
 * how big it is, how long it takes, what the customer reads. Pure.
 */
import { conditionHolds, type ProjectValues } from "../builder/valueConditions";
import { coreField, type CoreField } from "../forms/coreFields";
import { isObject, readNumber, readText } from "../platform/inputs";
import { extractSubmitFields, numberByUid } from "../scheduling/submitFields";
import { normalizeLabel } from "../templates/normalizeLabel";
import type { StepText } from "../templates/stepTexts";
import {
  isServiceKey,
  type Service,
  type ServiceRequirement,
} from "./definition";

/** A service as the project keeps it, with its name as it was then. */
export interface SubmitService {
  key: string;
  name: string;
}

/** What projects without a service are, as far as the platform counts. */
export const PV_SERVICE = "pv";

/** Photovoltaik, also as the company copied or renamed it. */
export const isPlant = ({ key, origin }: Pick<Service, "key" | "origin">) =>
  key === PV_SERVICE || origin === PV_SERVICE;

/** Only what was really chosen; [] for everything from before. */
export function servicesOf(
  submit: { services?: unknown } | null | undefined
): SubmitService[] {
  const services = submit?.services;
  return (Array.isArray(services) ? services : []).flatMap((entry) =>
    isObject(entry) && isServiceKey(entry.key)
      ? [{ key: entry.key, name: readText(entry.name) || entry.key }]
      : []
  );
}

/**
 * What filters, rules and conditions ask: without a choice a project counts
 * as Photovoltaik, if the company offers it.
 */
export function serviceKeysOf(
  submit: { services?: unknown } | null | undefined,
  known: readonly Pick<Service, "key">[]
): string[] {
  const chosen = servicesOf(submit).map(({ key }) => key);
  if (chosen.length) return chosen;
  return known.some(({ key }) => key === PV_SERVICE) ? [PV_SERVICE] : [];
}

/** What the project stores for these keys; a name that is there stays. */
export function asSubmitServices(
  keys: readonly string[],
  services: readonly Pick<Service, "key" | "name">[],
  before: readonly SubmitService[] = []
): SubmitService[] {
  return Array.from(new Set(keys)).flatMap((key) => {
    const old = before.find((entry) => entry.key === key);
    const service = services.find((entry) => entry.key === key);
    return old ?? (service ? { key, name: service.name } : []);
  });
}

/** Where questions of a service go in a common questionnaire. */
export const answerPrefix = (serviceKey: string): string => `${serviceKey}-`;

/**
 * The answers as this service knows them: in a questionnaire for several
 * services its questions carry its key in front (services/combineForms.ts).
 */
export function valuesForService(
  values: ProjectValues,
  serviceKey: string
): ProjectValues {
  const { answer } = values;
  if (!answer) return values;
  const prefix = answerPrefix(serviceKey);
  const own = Object.entries(answer).filter(([key]) => key.startsWith(prefix));
  if (!own.length) return values;
  return {
    ...values,
    answer: {
      ...answer,
      ...Object.fromEntries(
        own.map(([key, value]) => [key.slice(prefix.length), value])
      ),
    },
  };
}

// --- What is needed ------------------------------------------------------

export interface ProjectRequirement extends ServiceRequirement {
  /** Every service that asks for it. */
  services: SubmitService[];
}

/**
 * Everything these services need, each thing once: „Zählerkasten“ for two
 * services is one photo, needed for the earlier of both.
 */
export function requirementsFor(project: {
  services: readonly Service[];
  values: ProjectValues;
}): ProjectRequirement[] {
  const found = new Map<string, ProjectRequirement>();
  for (const service of project.services) {
    const values = valuesForService(project.values, service.key);
    const by = { key: service.key, name: service.name };
    for (const entry of service.requirements) {
      if (entry.when && !conditionHolds(entry.when, values)) continue;
      const label = `${entry.kind}:${entry.from}:${normalizeLabel(entry.title)}`;
      const known = found.get(label);
      if (!known) {
        found.set(label, { ...entry, services: [by] });
        continue;
      }
      const isEarlier = entry.phase < known.phase;
      found.set(label, {
        ...known,
        isRequired: known.isRequired || entry.isRequired,
        hint: known.hint || entry.hint,
        picture: known.picture || entry.picture,
        phase: isEarlier ? entry.phase : known.phase,
        step: isEarlier ? entry.step : known.step,
        services: [...known.services, by],
      });
    }
  }
  return Array.from(found.values()).sort((a, b) => a.phase - b.phase);
}

// --- How big, how long ---------------------------------------------------

export interface Measured {
  label: string;
  unit: string;
  /** Null: nobody has said it yet. */
  value: number | null;
}

/** The „Kennzahl“ of a service in a project; null: it has none. */
export function measureOf(
  service: Pick<Service, "key" | "measure">,
  submit: { data?: unknown; manual?: unknown } | null | undefined,
  values: ProjectValues
): Measured | null {
  const { label, unit, from, key } = service.measure;
  if (!label && !unit) return null;
  return {
    label,
    unit,
    value: measured(from, key, submit, valuesForService(values, service.key)),
  };
}

function measured(
  from: Service["measure"]["from"],
  key: string,
  submit: { data?: unknown; manual?: unknown } | null | undefined,
  values: ProjectValues
): number | null {
  // Like everywhere else in the platform: 0 means nobody has said it.
  if (from === "core" && key === "kwp") {
    return extractSubmitFields(submit).kWp || null;
  }
  if (from === "core") {
    return numberByUid(submit, coreField(key as CoreField).uid);
  }
  return from === "none" ? null : readNumber(values[from]?.[key]);
}

const amount = (value: number): string =>
  value.toLocaleString("de-AT", { maximumFractionDigits: 2 });

/** „9,8 kWp“; "" without a value. */
export const measureText = ({ value, unit }: Measured): string =>
  value === null ? "" : `${amount(value)} ${unit}`.trim();

export interface Effort {
  hours: number;
  people: number;
  /** The size is not known: only the basis. */
  isGuess: boolean;
}

/** Null: nobody has entered anything for this service. */
export function durationOf(
  { duration }: Pick<Service, "duration">,
  units: number | null
): Effort | null {
  const { baseHours, hoursPerUnit, people } = duration;
  if (!baseHours && !hoursPerUnit) return null;
  const isGuess = !!hoursPerUnit && units === null;
  return {
    hours: Math.round((baseHours + hoursPerUnit * (units ?? 0)) * 100) / 100,
    people,
    isGuess,
  };
}

/** What teams have to be able to do, each once. */
export const capabilitiesOf = (
  services: readonly Pick<Service, "capabilities">[]
): string[] =>
  Array.from(
    new Set(services.flatMap(({ capabilities }) => capabilities))
  ).sort();

// --- What the customer reads ---------------------------------------------

/**
 * The text of a step with the words of the service for this part of the
 * work, where somebody wrote some. With several services the one the step
 * belongs to counts, else the first that says something.
 */
export function textForServices(
  text: StepText,
  services: readonly Pick<Service, "key" | "phaseTexts">[],
  stepServices: readonly string[] = []
): StepText {
  if (text.phase === null) return text;
  const own = services.filter(({ key }) => stepServices.includes(key));
  const ordered = [
    ...(own.length === 1 ? own : []),
    ...services.filter((service) => !(own.length === 1 && own[0] === service)),
  ];
  const first = (field: "meaning" | "customer"): string =>
    ordered
      .map(({ phaseTexts }) => phaseTexts[text.phase as number]?.[field] ?? "")
      .find(Boolean) ?? "";
  return {
    ...text,
    meaning: first("meaning") || text.meaning,
    customer: first("customer") || text.customer,
  };
}
