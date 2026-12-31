/**
 * How a subscription runs: trial → active → payment open → read-only. Pure,
 * also for the browser. Nothing is ever deleted because of money: at the end
 * a company can still read, export and pay.
 */
import { todayInVienna } from "../platform/inputs";
import { type BillingInterval, type RunningPrice } from "./plans";

/**
 * - "none": never had a plan, or did not finish choosing one;
 * - "trial": everything works, nothing is paid yet;
 * - "active": paid, or an invoice is on its way;
 * - "pastDue": a payment did not come;
 * - "ended": cancelled and over.
 */
export const SUBSCRIPTION_STATES = [
  "none",
  "trial",
  "active",
  "pastDue",
  "ended",
] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export const STATE_NAMES: Record<SubscriptionState, string> = {
  none: "Kein Paket",
  trial: "Probezeit",
  active: "Aktiv",
  pastDue: "Zahlung offen",
  ended: "Beendet",
};

export const isRunning = (state: SubscriptionState): boolean =>
  state === "trial" || state === "active" || state === "pastDue";

/** Card and SEPA through Stripe, or an invoice the operator writes. */
export const PAYMENT_WAYS = ["stripe", "invoice"] as const;
export type PaymentWay = (typeof PAYMENT_WAYS)[number];

/** Which account the money goes through. */
export const GATEWAY_MODES = ["live", "test", "simulated"] as const;
export type GatewayMode = (typeof GATEWAY_MODES)[number];

/* ------------------------------------------------------------------ */
/* Days                                                                 */
/* ------------------------------------------------------------------ */

const DAY_MS = 24 * 60 * 60 * 1000;
export const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * DAY_MS);

/**
 * `count` months or years after the start; the 31st becomes the last day of
 * a shorter month and the 31st again after it.
 */
export function addIntervals(
  start: Date,
  interval: BillingInterval,
  count: number
): Date {
  const months = interval === "year" ? count * 12 : count;
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)
  ).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date;
}

/* ------------------------------------------------------------------ */
/* What still works                                                     */
/* ------------------------------------------------------------------ */

/** Days the operator can change (platform/features/billing.ts). */
export interface BillingDays {
  /** Mail before the trial ends. */
  trialMailDays: number;
  /** Second mail after a payment did not come; the first goes out at once. */
  secondMailDays: number;
  /** Read-only so many days after a payment did not come. */
  readOnlyDays: number;
  /** Last mail before that. */
  readOnlyWarnDays: number;
  /** Without a plan: read-only after so many days; 0 = never. */
  freeDays: number;
}

export interface SubscriptionTimes {
  state: SubscriptionState;
  /** Since when the company is there without a plan. */
  freeSince: Date | null;
  trialEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
  endedAt: Date | null;
  /** The operator gives more time. */
  extraTimeUntil: Date | null;
}

/** From when on the company can only read; null: not in sight. */
export function lockDate(
  subscription: SubscriptionTimes,
  days: Pick<BillingDays, "readOnlyDays" | "freeDays">
): Date | null {
  const { state, freeSince, pastDueSince, endedAt, extraTimeUntil } =
    subscription;
  const date =
    state === "none"
      ? freeSince && days.freeDays > 0
        ? addDays(freeSince, days.freeDays)
        : null
      : state === "pastDue"
        ? pastDueSince && addDays(pastDueSince, days.readOnlyDays)
        : state === "ended"
          ? endedAt
          : null;
  return date && extraTimeUntil && extraTimeUntil > date
    ? extraTimeUntil
    : date;
}

export function isLocked(
  subscription: SubscriptionTimes,
  days: Pick<BillingDays, "readOnlyDays" | "freeDays">,
  now: Date
): boolean {
  const date = lockDate(subscription, days);
  return !!date && date <= now;
}

/* ------------------------------------------------------------------ */
/* Mails                                                                */
/* ------------------------------------------------------------------ */

/** Mails the daily run sends by itself. */
export type NoticeKind =
  | "choosePlan"
  | "noPlan"
  | "trialEnds"
  | "paymentFailed"
  | "paymentReminder"
  | "soonReadOnly"
  | "readOnly"
  | "ended";

export interface Notice {
  kind: NoticeKind;
  /** Each goes out once; the day in it lets the next time count again. */
  key: string;
}

const notice = (kind: NoticeKind, day: Date): Notice => ({
  kind,
  key: `${kind}:${todayInVienna(day)}`,
});

/**
 * The one mail that fits now, or none. If the daily run was not there for a
 * while, only the latest one counts.
 */
export function noticeFor(
  subscription: SubscriptionTimes,
  days: BillingDays,
  now: Date
): Notice | null {
  const { state, trialEndsAt, cancelAtPeriodEnd, pastDueSince } = subscription;
  const lock = lockDate(subscription, days);
  const isNear = (date: Date, before: number) =>
    addDays(date, -before) <= now && now < date;

  if (state === "trial") {
    return trialEndsAt &&
      !cancelAtPeriodEnd &&
      isNear(trialEndsAt, days.trialMailDays)
      ? notice("trialEnds", trialEndsAt)
      : null;
  }
  if (!lock) return null;
  if (state === "none") {
    if (lock <= now) return notice("noPlan", lock);
    return isNear(lock, days.trialMailDays) ? notice("choosePlan", lock) : null;
  }
  if (state === "ended") return lock <= now ? notice("ended", lock) : null;
  if (state !== "pastDue" || !pastDueSince) return null;
  if (lock <= now) return notice("readOnly", lock);
  if (isNear(lock, days.readOnlyWarnDays)) return notice("soonReadOnly", lock);
  return addDays(pastDueSince, days.secondMailDays) <= now
    ? notice("paymentReminder", pastDueSince)
    : notice("paymentFailed", pastDueSince);
}

/* ------------------------------------------------------------------ */
/* Periods without Stripe                                               */
/* ------------------------------------------------------------------ */

/** What an invoiced (or simulated) subscription needs to go on by itself. */
export interface Ledger {
  state: SubscriptionState;
  interval: BillingInterval;
  /** The periods count from here. */
  anchor: Date;
  trialEndsAt: Date | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  endedAt: Date | null;
}

export interface Period {
  start: Date;
  end: Date;
}

/** The period that starts at `start`, counted from the anchor. */
export function periodFrom(
  anchor: Date,
  interval: BillingInterval,
  start: Date
): Period {
  let count = 1;
  while (addIntervals(anchor, interval, count) <= start) count++;
  return { start, end: addIntervals(anchor, interval, count) };
}

/**
 * Moves on to today: ends the trial, starts every period that is due and
 * ends what was cancelled. `begin` may change the plan at the start of a
 * period and gets to know each one, to write the invoice.
 */
export function moveOn<L extends Ledger>(
  ledger: L,
  now: Date,
  begin: (ledger: L, start: Date) => L
): { ledger: L; begun: { period: Period; ledger: L }[] } {
  const begun: { period: Period; ledger: L }[] = [];
  let current = ledger;
  // Ten years of months: a wrong date must not run for ever.
  for (let step = 0; step < 120 && isRunning(current.state); step++) {
    const end =
      current.state === "trial" ? current.trialEndsAt : current.periodEnd;
    if (!end || end > now) break;
    if (current.cancelAtPeriodEnd) {
      current = { ...current, state: "ended", endedAt: end };
      break;
    }
    if (current.state === "trial") {
      current = { ...current, state: "active", anchor: end };
    }
    current = begin(current, end);
    const period = periodFrom(current.anchor, current.interval, end);
    current = { ...current, periodStart: period.start, periodEnd: period.end };
    begun.push({ period, ledger: current });
  }
  return { ledger: current, begun };
}

/**
 * What a change costs at once, net: the new price for the rest of the time,
 * less what is paid for it already. From a month to a year a new year starts
 * now. Never less than nothing: less money counts at the end of the period.
 */
export function prorated(
  current: RunningPrice & Period,
  next: RunningPrice,
  now: Date
): number {
  const total = current.end.getTime() - current.start.getTime();
  const left = Math.min(
    1,
    Math.max(0, (current.end.getTime() - now.getTime()) / total)
  );
  const rest = current.netCents * left;
  const due =
    current.interval === next.interval ? next.netCents * left : next.netCents;
  return Math.max(0, Math.round(due - rest));
}

/* ------------------------------------------------------------------ */
/* What people see                                                      */
/* ------------------------------------------------------------------ */

/** The change that waits for the end of the period. */
export interface PlannedChange {
  planId: string;
  interval: BillingInterval;
  persons: number;
  baseCents: number;
  personCents: number;
  /** When it counts. */
  at: string;
  /** Asked for by the company, or a new price of the operator. */
  reason: "company" | "price";
}

/** A subscription as the company and the operator see it. */
export interface SubscriptionView {
  state: SubscriptionState;
  payment: PaymentWay | null;
  /** Null: not through a payment service. */
  mode: GatewayMode | null;
  planId: string | null;
  planName: string;
  interval: BillingInterval;
  persons: number;
  baseCents: number;
  personCents: number;
  netCents: number;
  discount: { code: string; text: string; endsAt: string | null } | null;
  trialEndsAt: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  endedAt: string | null;
  pastDueSince: string | null;
  /** When it becomes read-only if nothing happens. */
  lockAt: string | null;
  isLocked: boolean;
  /** Where the open amount can be paid. */
  openInvoice: { url: string | null; grossCents: number } | null;
  planned: PlannedChange | null;
  /** „Karte •••• 4242“ */
  paidWith: string;
  startedAt: string | null;
}

export type PaymentState = "open" | "paid" | "void";
export const PAYMENT_STATE_NAMES: Record<PaymentState, string> = {
  open: "Offen",
  paid: "Bezahlt",
  void: "Storniert",
};

/** One invoice, from Stripe or written down for „auf Rechnung“. */
export interface PaymentView {
  id: string;
  number: string;
  text: string;
  state: PaymentState;
  netCents: number;
  taxCents: number;
  grossCents: number;
  createdAt: string;
  dueAt: string | null;
  paidAt: string | null;
  /** The invoice at Stripe. */
  url: string | null;
  mode: GatewayMode | null;
}
