/**
 * Zusatzleistungen (Regie): what was done on site beyond the order — pure.
 *
 *   eingetragen → geprüft → dem Kunden gezeigt → vom Kunden bestätigt
 *             ↘ zurückgegeben (with a reason, then changed and checked again)
 *
 * Monteure write it down, the office checks it and adds the price. The price
 * is for the office only: neither Monteure nor customers get it sent.
 */
import type { StoredFile } from "../auth/submitInput";
import {
  isObject,
  omitFields,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { parseEuro } from "../platform/money";
import type { Sourced } from "../platform/provenance";
import type { OrderRole } from "../auth/access";
import { parseKm, parsePersons, parseWorkDay, roundHours } from "./workTime";

export const EXTRA_LIMITS = {
  what: 1_000,
  material: 1_000,
  performedBy: 200,
  hours: 24,
  photos: 20,
  reason: 500,
} as const;

export const EXTRA_STATES = {
  open: "Noch nicht geprüft",
  checked: "Geprüft",
  returned: "Zurückgegeben",
} as const;
export type ExtraState = keyof typeof EXTRA_STATES;

export interface ExtraServiceInput {
  day: string;
  what: string;
  persons: number;
  /** For each person. */
  hours: number;
  material: string;
  km: number;
  /** Who did it, as typed. */
  performedBy: string;
}

/** Net price in cents, with its source. */
export type ExtraPrice = Omit<Sourced<number>, "value"> & { cents: number };

export interface ExtraService extends ExtraServiceInput {
  _id: string;
  photos: StoredFile[];
  createdBy: string;
  state: ExtraState;
  /** Why it was given back. */
  reason: string;
  price: ExtraPrice | null;
  /** Since when the customer sees it. */
  sharedAt: Date | string | null;
  confirmed: { userId: string; name: string; at: Date | string } | null;
}

/** Hours of all people together. */
export const extraHours = (
  service: Pick<ExtraServiceInput, "hours" | "persons">
): number => roundHours(service.hours * service.persons);

export function parseExtraService(
  body: unknown,
  today?: string
): { value: ExtraServiceInput } | { error: string } {
  const input = isObject(body) ? body : {};
  const what = readText(input.what);
  if (!what) return { error: "Bitte eintragen, was gemacht wurde." };
  const day = parseWorkDay(input.day, today);
  if ("error" in day) return day;
  const persons = parsePersons(input.persons);
  if ("error" in persons) return persons;
  const hours = readNumber(input.hours === "" ? 0 : input.hours);
  if (hours === null || hours < 0 || hours > EXTRA_LIMITS.hours) {
    return { error: "Bitte die Stunden je Person eintragen." };
  }
  const km = parseKm(input.km);
  if ("error" in km) return km;
  const material = readText(input.material);
  if (
    what.length > EXTRA_LIMITS.what ||
    material.length > EXTRA_LIMITS.material
  ) {
    return { error: `Bitte höchstens ${EXTRA_LIMITS.what} Zeichen.` };
  }
  return {
    value: {
      day: day.value,
      what,
      persons: persons.value,
      hours: roundHours(hours),
      material,
      km: km.value,
      performedBy: readText(input.performedBy).slice(
        0,
        EXTRA_LIMITS.performedBy
      ),
    },
  };
}

/**
 * { euro: "120,50", assumed } from the office; null takes the price away.
 * With source and day, like every price.
 */
export function parseExtraPrice(
  value: unknown,
  today: string = todayInVienna()
): { value: ExtraPrice | null } | { error: string } {
  const input = isObject(value) ? value : {};
  if (value === null || !readText(input.euro)) return { value: null };
  const cents = parseEuro(input.euro);
  if (cents === null || cents < 0) {
    return { error: "Bitte den Preis in Euro eintragen, z. B. 120,50." };
  }
  return {
    value: {
      cents,
      source: "vom Büro eingetragen",
      assumed: input.assumed === true,
      asOf: today,
    },
  };
}

/** What the customer was shown must not change behind their back. */
export const isLocked = (service: Pick<ExtraService, "sharedAt">): boolean =>
  !!service.sharedAt;

export interface ExtraActor {
  role: OrderRole;
  mayManage: boolean;
  dbUserId: string;
}

/**
 * May change or delete the entry: the office, and who wrote it as long as it
 * is not checked. Nobody while the customer sees it.
 */
export function mayEditExtra(
  { role, mayManage, dbUserId }: ExtraActor,
  service: Pick<ExtraService, "sharedAt" | "state" | "createdBy">
): boolean {
  if (isLocked(service)) return false;
  if (mayManage) return true;
  return (
    (role === "crew" || role === "office") &&
    service.state !== "checked" &&
    service.createdBy === dbUserId
  );
}

export const EXTRA_ACTIONS = [
  "check",
  "return",
  "share",
  "unshare",
  "confirm",
] as const;
export type ExtraAction = (typeof EXTRA_ACTIONS)[number];

export const isExtraAction = (value: unknown): value is ExtraAction =>
  EXTRA_ACTIONS.includes(value as ExtraAction);

const SHOWN_LABELS = { shown: "Dem Kunden gezeigt", confirmed: "Bestätigt" };

/** Where it stands, in words. */
export function extraStateLabel(
  service: Pick<ExtraService, "state" | "sharedAt" | "confirmed">
): string {
  if (service.confirmed) return SHOWN_LABELS.confirmed;
  if (service.sharedAt) return SHOWN_LABELS.shown;
  return EXTRA_STATES[service.state];
}

/**
 * What a step changes and from which state it is possible. The `filter`
 * belongs into the update, so that two clicks count once.
 */
export function extraStep(
  action: ExtraAction,
  actor: ExtraActor,
  service: Pick<ExtraService, "state" | "sharedAt" | "confirmed">,
  input: {
    reason?: unknown;
    name?: string;
    now: Date;
    /** The customer signs on this very screen, whoever is logged in. */
    isSigned?: boolean;
  }
):
  | { filter: Record<string, unknown>; update: Partial<ExtraService> }
  | { error: string; isForbidden?: boolean } {
  if (action === "confirm") {
    const isOnSite =
      input.isSigned && (actor.role === "crew" || actor.mayManage);
    if (actor.role !== "customer" && !isOnSite) {
      return { error: "Bestätigen kann nur der Kunde.", isForbidden: true };
    }
    if (service.confirmed) return { error: "Das ist schon bestätigt." };
    if (!service.sharedAt) return { error: "Das gibt es nicht mehr." };
    return {
      filter: { sharedAt: { $ne: null }, confirmed: null },
      update: {
        confirmed: {
          userId: actor.dbUserId,
          name: input.name ?? "",
          at: input.now,
        },
      },
    };
  }
  if (!actor.mayManage) {
    return { error: "Prüfen darf nur das Büro.", isForbidden: true };
  }
  if (service.confirmed) {
    return { error: "Der Kunde hat das bestätigt. Es bleibt, wie es ist." };
  }
  switch (action) {
    case "check":
      return service.sharedAt
        ? { error: "Der Kunde sieht das schon." }
        : {
            filter: { sharedAt: null },
            update: { state: "checked", reason: "" },
          };
    case "return": {
      const reason = readText(input.reason).slice(0, EXTRA_LIMITS.reason);
      if (!reason) return { error: "Bitte schreiben, was noch fehlt." };
      return service.sharedAt
        ? { error: "Zuerst die Freigabe für den Kunden zurücknehmen." }
        : { filter: { sharedAt: null }, update: { state: "returned", reason } };
    }
    case "share":
      return service.state === "checked"
        ? {
            filter: { state: "checked", sharedAt: null },
            update: { sharedAt: input.now },
          }
        : { error: "Zuerst prüfen, dann dem Kunden zeigen." };
    case "unshare":
      return {
        filter: { confirmed: null },
        update: { sharedAt: null },
      };
  }
}

/** What people who are not the office get: no price. */
const OFFICE_FIELDS = ["price"] as const;
/** Inside of the house. */
const INTERNAL_FIELDS = [
  ...OFFICE_FIELDS,
  "createdBy",
  "state",
  "reason",
] as const;

/**
 * The entries as this side may see them. The customer only gets what the
 * office shows them; nobody but the office gets a price.
 */
export function extraServicesFor(
  role: OrderRole,
  canSeePrices: boolean,
  services: readonly ExtraService[]
): Partial<ExtraService>[] {
  if (role === "guest") return [];
  if (role === "customer") {
    return services
      .filter((service) => service.sharedAt)
      .map((service) => ({
        ...omitFields(service, INTERNAL_FIELDS),
        confirmed: service.confirmed
          ? { ...service.confirmed, userId: "" }
          : null,
      }));
  }
  return role === "office" && canSeePrices
    ? [...services]
    : services.map((service) => omitFields(service, OFFICE_FIELDS));
}
