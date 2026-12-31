/**
 * The functions of the platform that can be switched on and off, with their
 * settings — pure, for the server and the browser. The list is code, the
 * values are one document in the database (featureStore.ts).
 *
 * Ask on the server with `isFeatureOn` / `featureConfig` (featureStore.ts)
 * or `requireFeature` (routes), in the dashboard with `useFeatures`.
 */
import { isObject, readNumber } from "./inputs";
import { AccessContext, hasAnyRight, STAFF_RIGHTS } from "../auth/access";
import { BILLING_FEATURES } from "./features/billing";
import { BUILDER_FEATURES } from "./features/builder";
import { CALENDAR_FEATURES } from "./features/calendar";
import { CLOSING_FEATURES } from "./features/closing";
import { COMPANY_FEATURES } from "./features/companies";
import { DAILY_FEATURES } from "./features/daily";
import {
  FeatureAudience,
  FeatureConfigOf,
  FeatureDefinition,
  FeatureField,
} from "./features/definition";
import { FORM_FEATURES } from "./features/forms";
import { GENERAL_FEATURES } from "./features/general";
import { MESSAGE_FEATURES } from "./features/messages";
import { OFFER_FEATURES } from "./features/offers";
import { ORDER_FEATURES } from "./features/orders";
import { PORTAL_FEATURES } from "./features/portal";
import { WEBSITE_FEATURES } from "./features/website";
import { isOperatorId } from "./tenant";

const FEATURES = {
  ...GENERAL_FEATURES,
  ...OFFER_FEATURES,
  ...ORDER_FEATURES,
  ...CALENDAR_FEATURES,
  ...MESSAGE_FEATURES,
  ...CLOSING_FEATURES,
  ...DAILY_FEATURES,
  ...WEBSITE_FEATURES,
  ...FORM_FEATURES,
  ...PORTAL_FEATURES,
  ...BUILDER_FEATURES,
  ...COMPANY_FEATURES,
  ...BILLING_FEATURES,
};

export type FeatureKey = keyof typeof FEATURES;
export type FeatureConfig<K extends FeatureKey> = FeatureConfigOf<
  (typeof FEATURES)[K]
>;

/** In the order of the settings page. */
export const FEATURE_GROUPS = [
  { key: "offers", name: "Angebote", features: keysOf(OFFER_FEATURES) },
  { key: "orders", name: "Aufträge", features: keysOf(ORDER_FEATURES) },
  {
    key: "calendar",
    name: "Montagekalender",
    features: keysOf(CALENDAR_FEATURES),
  },
  { key: "messages", name: "Nachrichten", features: keysOf(MESSAGE_FEATURES) },
  { key: "closing", name: "Abschluss", features: keysOf(CLOSING_FEATURES) },
  { key: "daily", name: "Alltag", features: keysOf(DAILY_FEATURES) },
  { key: "website", name: "Website", features: keysOf(WEBSITE_FEATURES) },
  { key: "forms", name: "Fragebögen", features: keysOf(FORM_FEATURES) },
  {
    key: "portal",
    name: "Kunden und Subfirmen",
    features: keysOf(PORTAL_FEATURES),
  },
  { key: "builder", name: "Anpassen", features: keysOf(BUILDER_FEATURES) },
  { key: "companies", name: "Firmen", features: keysOf(COMPANY_FEATURES) },
  { key: "billing", name: "Abos", features: keysOf(BILLING_FEATURES) },
  { key: "general", name: "Allgemein", features: keysOf(GENERAL_FEATURES) },
] as const satisfies readonly {
  key: string;
  name: string;
  features: readonly FeatureKey[];
}[];

export type FeatureGroupKey = (typeof FEATURE_GROUPS)[number]["key"];

function keysOf<T extends object>(features: T): (keyof T)[] {
  return Object.keys(features) as (keyof T)[];
}

export const FEATURE_KEYS: readonly FeatureKey[] = keysOf(FEATURES);

export const isFeatureKey = (key: string): key is FeatureKey =>
  Object.prototype.hasOwnProperty.call(FEATURES, key);

export const featureDefinition = (key: FeatureKey): FeatureDefinition =>
  FEATURES[key];

/** May this company switch the function itself? See `operatorOnly`. */
export const isFeatureOf = (key: FeatureKey, companyId: string): boolean =>
  !featureDefinition(key).operatorOnly || isOperatorId(companyId);

type FieldValue = string | number | boolean;

export interface FeatureState {
  /** The switch itself, as the settings page shows it. */
  on: boolean;
  /** On, and so is everything it needs: this is what counts. */
  active: boolean;
  config: Record<string, FieldValue>;
}

export type FeatureStates = Record<FeatureKey, FeatureState>;

/** A stored value that no longer fits falls back to the standard. */
function readField(field: FeatureField, value: unknown): FieldValue {
  switch (field.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value)
        ? Math.min(Math.max(value, field.min), field.max)
        : field.standard;
    case "yesNo":
      return typeof value === "boolean" ? value : field.standard;
    case "choice":
      return field.options.some((option) => option.value === value)
        ? (value as string)
        : field.standard;
    case "text":
      return typeof value === "string"
        ? value.slice(0, field.maxLength)
        : field.standard;
  }
}

function readConfig(
  definition: FeatureDefinition,
  stored: unknown
): Record<string, FieldValue> {
  const values = isObject(stored) ? stored : {};
  return Object.fromEntries(
    Object.entries(definition.fields ?? {}).map(([name, field]) => [
      name,
      readField(field, values[name]),
    ])
  );
}

/**
 * Every function with its switch and values. `stored` is what the database
 * holds: unknown functions are left out, missing or outdated values count as
 * the standard. Never throws.
 */
export function resolveFeatures(stored: unknown): FeatureStates {
  const values = isObject(stored) ? stored : {};
  const states = {} as FeatureStates;
  for (const key of FEATURE_KEYS) {
    const definition = featureDefinition(key);
    const own = isObject(values[key]) ? values[key] : {};
    const on = typeof own.on === "boolean" ? own.on : definition.startsOn;
    states[key] = {
      on,
      active: on,
      config: readConfig(definition, own.config),
    };
  }
  return activate(states);
}

/** Works out `active` from the switches. */
function activate(states: FeatureStates): FeatureStates {
  for (const key of FEATURE_KEYS) {
    states[key].active = [key, ...requirementsOf(key)].every(
      (needed) => states[needed].on
    );
  }
  return states;
}

/**
 * The functions of a company: its own switches, and for what is about the
 * platform (`operatorOnly`) those of the operator.
 */
export function withPlatformFeatures(
  own: FeatureStates,
  platform: FeatureStates
): FeatureStates {
  const states = {} as FeatureStates;
  for (const key of FEATURE_KEYS) {
    const from = featureDefinition(key).operatorOnly ? platform : own;
    states[key] = { ...from[key] };
  }
  return activate(states);
}

/** What a function needs, directly and through others. */
function requirementsOf(key: FeatureKey): FeatureKey[] {
  const needed: FeatureKey[] = [];
  let next = featureDefinition(key).requires;
  while (next && isFeatureKey(next) && !needed.includes(next)) {
    needed.push(next);
    next = featureDefinition(next).requires;
  }
  return needed;
}

/** Functions that are switched on, with their values, by key. */
export type KnownFeatures = Partial<
  Record<FeatureKey, Record<string, FieldValue>>
>;

/**
 * The active functions this user may know about (see FeatureAudience), for
 * the dashboard. What is missing is off or none of their business.
 */
export function featuresFor(
  ctx: Pick<
    AccessContext,
    "accessRights" | "isAdmin" | "isMontageAdmin" | "montageTeamId"
  >,
  states: FeatureStates
): KnownFeatures {
  const office =
    ctx.isMontageAdmin ||
    hasAnyRight(ctx.accessRights, [
      ...STAFF_RIGHTS,
      "offer:*",
      "offer:release",
    ]);
  const audiences: FeatureAudience[] = [
    "everyone",
    ...(office || ctx.montageTeamId ? (["crew"] as const) : []),
    ...(office ? (["office"] as const) : []),
  ];
  const known: KnownFeatures = {};
  for (const key of FEATURE_KEYS) {
    if (!states[key].active) continue;
    if (!audiences.includes(featureDefinition(key).knownTo)) continue;
    known[key] = states[key].config;
  }
  return known;
}

/** One function as the settings page sends it; numbers may be typed text. */
export interface FeatureInput {
  on: boolean;
  config: Record<string, unknown>;
}

/** What to store for a function. */
export interface StoredFeature {
  on: boolean;
  config: Record<string, FieldValue>;
}

const formatNumber = (value: number) =>
  String(value)
    .replace(".", ",")
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function parseField(
  field: FeatureField,
  value: unknown
): { value: FieldValue } | { error: string } {
  switch (field.type) {
    case "number": {
      const number = readNumber(value);
      const step = 10 ** (field.decimals ?? 0);
      const fits =
        number !== null &&
        number >= field.min &&
        number <= field.max &&
        Math.abs(number * step - Math.round(number * step)) < 1e-9;
      return fits
        ? { value: number }
        : {
            error: `Bitte eine ${field.decimals ? "" : "ganze "}Zahl von ${formatNumber(field.min)} bis ${formatNumber(field.max)} eintragen.`,
          };
    }
    case "yesNo":
      return typeof value === "boolean"
        ? { value }
        : { error: "Bitte ja oder nein wählen." };
    case "choice":
      return field.options.some((option) => option.value === value)
        ? { value: value as string }
        : { error: "Bitte etwas aus der Liste wählen." };
    case "text": {
      const text = typeof value === "string" ? value.trim() : null;
      if (text === null) return { error: "Bitte einen Text eintragen." };
      return text.length <= field.maxLength
        ? { value: text }
        : { error: `Bitte höchstens ${field.maxLength} Zeichen.` };
    }
  }
}

/** Errors by „function“ or „function.field“. */
export type FeatureErrors = Record<string, string>;

/**
 * Checks what the settings page sends for one group. Only functions of that
 * group count, and only fields they have; anything else is refused, so a
 * typing error in code shows up at once.
 */
export function parseFeatureGroup(body: unknown):
  | {
      group: FeatureGroupKey;
      values: Partial<Record<FeatureKey, StoredFeature>>;
    }
  | { errors: FeatureErrors } {
  const input = isObject(body) ? body : {};
  const group = FEATURE_GROUPS.find((entry) => entry.key === input.group);
  if (!group || !isObject(input.features)) {
    return { errors: { group: "Diesen Bereich gibt es nicht." } };
  }
  const errors: FeatureErrors = {};
  const values: Partial<Record<FeatureKey, StoredFeature>> = {};

  for (const [key, raw] of Object.entries(input.features)) {
    if (!(group.features as readonly string[]).includes(key)) {
      errors[key] = "Diese Funktion gibt es hier nicht.";
      continue;
    }
    if (!isObject(raw) || typeof raw.on !== "boolean") {
      errors[key] = "Bitte ein- oder ausschalten.";
      continue;
    }
    const definition = featureDefinition(key as FeatureKey);
    const sent = isObject(raw.config) ? raw.config : {};
    const config: Record<string, FieldValue> = {};
    for (const [name, field] of Object.entries(definition.fields ?? {})) {
      const result = parseField(field, sent[name]);
      if ("error" in result) errors[`${key}.${name}`] = result.error;
      else config[name] = result.value;
    }
    const complete =
      Object.keys(config).length ===
      Object.keys(definition.fields ?? {}).length;
    const mismatch = complete ? definition.check?.(config) : null;
    if (mismatch) errors[key] = mismatch;
    values[key as FeatureKey] = { on: raw.on, config };
  }
  return Object.keys(errors).length ? { errors } : { group: group.key, values };
}

/** One line of the Änderungsprotokoll (see `recordChanges`). */
export interface NamedChange {
  key: string;
  before: FieldValue | null;
  after: FieldValue | null;
}

/** What a save really changed, with the names of the settings page. */
export function featureChanges(
  before: FeatureStates,
  values: Partial<Record<FeatureKey, StoredFeature>>
): { changed: FeatureKey[]; changes: NamedChange[] } {
  const changed: FeatureKey[] = [];
  const changes: NamedChange[] = [];
  for (const key of FEATURE_KEYS) {
    const next = values[key];
    if (!next) continue;
    const definition = featureDefinition(key);
    const found: NamedChange[] = [];
    if (before[key].on !== next.on) {
      found.push({
        key: definition.name,
        before: before[key].on,
        after: next.on,
      });
    }
    for (const [name, field] of Object.entries(definition.fields ?? {})) {
      if (before[key].config[name] !== next.config[name]) {
        found.push({
          key: `${definition.name}: ${field.label}`,
          before: before[key].config[name],
          after: next.config[name],
        });
      }
    }
    if (found.length) {
      changed.push(key);
      changes.push(...found);
    }
  }
  return { changed, changes };
}
