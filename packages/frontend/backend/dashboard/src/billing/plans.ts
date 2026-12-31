/**
 * Plans („Pakete“): what they cost and allow, and what a change means. Pure,
 * also for the browser. Prices are net and in cents; there is none in the
 * code, the operator enters them.
 */
import { isFeatureKey } from "../platform/features";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
} from "../platform/companyRules";
import { isObject, readNumber, readText } from "../platform/inputs";
import {
  formatCents,
  parseEuro,
  sumCents,
  timesCents,
} from "../platform/money";
import { ROOMS, type Room } from "./rooms";

export const INTERVALS = {
  month: { name: "Monatlich", per: "im Monat" },
  year: { name: "Jährlich", per: "im Jahr" },
} as const;
export type BillingInterval = keyof typeof INTERVALS;
export const isInterval = (value: unknown): value is BillingInterval =>
  value === "month" || value === "year";

/** The highest number of each; null = no limit. Storage is in GB here. */
export interface PlanLimits extends Record<Room, number | null> {
  ownDomain: boolean;
  singleSignOn: boolean;
}

export interface PlanInput {
  name: string;
  description: string;
  /** What the company gets, for the list of plans. */
  points: string[];
  /** Null: not offered in this rhythm. */
  monthCents: number | null;
  yearCents: number | null;
  /** For each person beyond the limit; null: there are none. */
  personMonthCents: number | null;
  personYearCents: number | null;
  trialDays: number;
  limits: PlanLimits;
  /** Null: every function. */
  features: string[] | null;
  kinds: NewCompanyKind[];
  visible: boolean;
  order: number;
}

export interface Plan extends PlanInput {
  id: string;
  /** Only those who have it keep it. */
  retired: boolean;
}

/** What a company chooses. `persons` are the additional ones. */
export interface PlanChoice {
  planId: string;
  interval: BillingInterval;
  persons: number;
}

export const PLAN_LIMITS = {
  name: 60,
  description: 300,
  points: 12,
  point: 120,
  trialDays: 365,
  persons: 1000,
  order: 999,
} as const;

/* ------------------------------------------------------------------ */
/* Reading what the operator typed                                      */
/* ------------------------------------------------------------------ */

export type PlanErrors = Record<string, string>;

const WHOLE = "Bitte eine ganze Zahl eintragen oder leer lassen.";

function readLimit(value: unknown, most = 1_000_000): number | null | "wrong" {
  if (value === null || value === undefined || value === "") return null;
  const number = readNumber(value);
  return number !== null &&
    Number.isInteger(number) &&
    number >= 0 &&
    number <= most
    ? number
    : "wrong";
}

/** Cents as a number, or what somebody typed. Empty is null. */
function readPrice(value: unknown): number | null | "wrong" {
  if (value === null || value === undefined || value === "") return null;
  const cents = typeof value === "number" ? value : parseEuro(value);
  return cents !== null &&
    Number.isInteger(cents) &&
    cents >= 0 &&
    cents <= 100_000_000
    ? cents
    : "wrong";
}

export function parsePlan(
  body: unknown
): { value: PlanInput } | { errors: PlanErrors } {
  const input = isObject(body) ? body : {};
  const errors: PlanErrors = {};
  const name = readText(input.name);
  if (!name) errors.name = "Bitte einen Namen eintragen.";
  else if (name.length > PLAN_LIMITS.name) {
    errors.name = `Höchstens ${PLAN_LIMITS.name} Zeichen.`;
  }
  const description = readText(input.description);
  if (description.length > PLAN_LIMITS.description) {
    errors.description = `Höchstens ${PLAN_LIMITS.description} Zeichen.`;
  }
  const points = (Array.isArray(input.points) ? input.points : [])
    .map(readText)
    .filter(Boolean);
  if (points.length > PLAN_LIMITS.points) {
    errors.points = `Höchstens ${PLAN_LIMITS.points} Punkte.`;
  } else if (points.some((point) => point.length > PLAN_LIMITS.point)) {
    errors.points = `Höchstens ${PLAN_LIMITS.point} Zeichen je Punkt.`;
  }

  const price = (key: string): number | null => {
    const cents = readPrice(input[key]);
    if (cents !== "wrong") return cents;
    errors[key] = "Bitte einen Betrag eintragen, z. B. 12,50.";
    return null;
  };
  const monthCents = price("monthCents");
  const yearCents = price("yearCents");
  const personMonthCents = price("personMonthCents");
  const personYearCents = price("personYearCents");
  if (
    monthCents === null &&
    yearCents === null &&
    !errors.monthCents &&
    !errors.yearCents
  ) {
    errors.monthCents = "Bitte mindestens einen Preis eintragen.";
  }

  const trial = readLimit(input.trialDays, PLAN_LIMITS.trialDays);
  if (trial === "wrong") {
    errors.trialDays = `Bitte 0 bis ${PLAN_LIMITS.trialDays} Tage eintragen.`;
  }

  const given = isObject(input.limits) ? input.limits : {};
  const limits = {
    ownDomain: given.ownDomain === true,
    singleSignOn: given.singleSignOn === true,
  } as PlanLimits;
  for (const room of Object.keys(ROOMS) as Room[]) {
    const most = readLimit(given[room]);
    if (most === "wrong") errors[`limits.${room}`] = WHOLE;
    else limits[room] = most;
  }

  const features = Array.isArray(input.features)
    ? Array.from(
        new Set(
          input.features.filter(
            (key): key is string => typeof key === "string" && isFeatureKey(key)
          )
        )
      )
    : null;
  const kinds = (Object.keys(NEW_COMPANY_KINDS) as NewCompanyKind[]).filter(
    (kind) => Array.isArray(input.kinds) && input.kinds.includes(kind)
  );
  if (!kinds.length) {
    errors.kinds = "Bitte wählen, für welche Firmen das Paket ist.";
  }
  const order = readLimit(input.order, PLAN_LIMITS.order);
  if (order === "wrong") {
    errors.order = `Bitte 0 bis ${PLAN_LIMITS.order} eintragen.`;
  }

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      name,
      description,
      points,
      monthCents,
      yearCents,
      personMonthCents,
      personYearCents,
      trialDays: trial === "wrong" ? 0 : (trial ?? 0),
      limits,
      features,
      kinds,
      visible: input.visible === true,
      order: order === "wrong" ? 0 : (order ?? 0),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Prices                                                               */
/* ------------------------------------------------------------------ */

export interface PlanPrice {
  baseCents: number;
  personCents: number;
  persons: number;
  /** Net, for one month or year. */
  netCents: number;
}

export const priceFrom = (
  baseCents: number,
  personCents: number,
  persons: number
): PlanPrice => ({
  baseCents,
  personCents,
  persons,
  netCents: sumCents([baseCents, timesCents(personCents, persons)]),
});

/** Null if the plan is not offered like this. */
export function priceOf(
  plan: PlanInput,
  { interval, persons }: Pick<PlanChoice, "interval" | "persons">
): PlanPrice | null {
  const base = interval === "year" ? plan.yearCents : plan.monthCents;
  const person =
    interval === "year" ? plan.personYearCents : plan.personMonthCents;
  if (base === null || (persons > 0 && person === null)) return null;
  return priceFrom(base, person ?? 0, persons);
}

/** To compare a month with a year. Not rounded, never shown. */
export const perMonth = (
  netCents: number,
  interval: BillingInterval
): number => (interval === "year" ? netCents / 12 : netCents);

export const priceText = (
  netCents: number,
  interval: BillingInterval
): string =>
  interval === "year"
    ? `${formatCents(netCents)} im Jahr`
    : `${formatCents(netCents)} im Monat`;

export function parseChoice(body: unknown): PlanChoice | null {
  const input = isObject(body) ? body : {};
  const persons = readLimit(input.persons, PLAN_LIMITS.persons);
  if (
    typeof input.planId !== "string" ||
    !isInterval(input.interval) ||
    persons === "wrong"
  ) {
    return null;
  }
  return {
    planId: input.planId,
    interval: input.interval,
    persons: persons ?? 0,
  };
}

/** May this company take the plan now? */
export const isOfferedTo = (plan: Plan, kind: string): boolean =>
  plan.visible && !plan.retired && (plan.kinds as string[]).includes(kind);

/** The cheapest one it may take, the first of the list if two cost the same. */
export function smallestPlan(
  plans: readonly Plan[],
  kind: string
): Plan | null {
  const cost = ({ monthCents, yearCents }: Plan) =>
    monthCents ?? (yearCents === null ? Infinity : perMonth(yearCents, "year"));
  return plans
    .filter((plan) => isOfferedTo(plan, kind))
    .reduce<Plan | null>(
      (best, plan) => (best && cost(best) <= cost(plan) ? best : plan),
      null
    );
}

/* ------------------------------------------------------------------ */
/* Changing                                                             */
/* ------------------------------------------------------------------ */

export interface RunningPrice {
  interval: BillingInterval;
  netCents: number;
}

/**
 * More, or for longer: at once, only the rest of the time is charged. Less,
 * or for shorter: at the end of what is paid already. In the trial nothing
 * is paid yet, so everything counts at once.
 */
export function changeTiming(
  current: RunningPrice,
  next: RunningPrice,
  isTrial: boolean
): "now" | "periodEnd" {
  if (isTrial) return "now";
  if (current.interval !== next.interval) {
    return next.interval === "year" ? "now" : "periodEnd";
  }
  return next.netCents >= current.netCents ? "now" : "periodEnd";
}
