/** What comes in: numbers for the operator's page „Umsatz“. Pure. */
import { csvText } from "../closing/invoiceExport";
import { formatDay, todayInVienna } from "../platform/inputs";
import { sumCents } from "../platform/money";
import { discountOf } from "./coupons";
import { type BillingInterval, perMonth, priceFrom } from "./plans";
import {
  addIntervals,
  isRunning,
  PAYMENT_STATE_NAMES,
  type PaymentState,
  type SubscriptionState,
} from "./subscriptionRules";

export interface RevenueSubscription {
  companyId: string;
  companyName: string;
  planName: string;
  state: SubscriptionState;
  interval: BillingInterval;
  persons: number;
  baseCents: number;
  personCents: number;
  discount: {
    percent: number | null;
    cents: number | null;
    endsAt: Date | null;
  } | null;
  cancelAtPeriodEnd: boolean;
  /** When it is over, if cancelled. */
  periodEnd: Date | null;
  cancelReason: string;
  startedAt: Date | null;
  endedAt: Date | null;
}

export interface RevenuePayment {
  companyId: string;
  companyName: string;
  number: string;
  text: string;
  state: PaymentState;
  netCents: number;
  taxCents: number;
  grossCents: number;
  taxNote: string;
  issuedAt: Date;
  dueAt: Date | null;
  paidAt: Date | null;
  /** Through the payment service, or „auf Rechnung“. */
  isOnline: boolean;
}

export interface MonthRevenue {
  /** YYYY-MM */
  month: string;
  /** Paid in this month. */
  netCents: number;
  /** Companies that paid something. */
  companies: number;
  started: number;
  ended: number;
}

export interface Revenue {
  /** What the running subscriptions bring in a month, without trials. */
  monthlyCents: number;
  running: number;
  trials: number;
  pastDue: number;
  /** Cancelled, but still running. */
  leaving: {
    companyId: string;
    companyName: string;
    planName: string;
    day: string | null;
    reason: string;
  }[];
  open: {
    companyId: string;
    companyName: string;
    text: string;
    grossCents: number;
    dueAt: string | null;
    isLate: boolean;
  }[];
  openCents: number;
  /** The last twelve, the oldest first. */
  months: MonthRevenue[];
  plans: { planName: string; companies: number; monthlyCents: number }[];
}

const monthOf = (date: Date): string => todayInVienna(date).slice(0, 7);

/** What one subscription brings in a month, with its voucher. */
function monthlyNet(subscription: RevenueSubscription, now: Date): number {
  const { baseCents, personCents, persons, discount, interval } = subscription;
  const { netCents } = priceFrom(baseCents, personCents, persons);
  const off =
    discount && (!discount.endsAt || now < discount.endsAt)
      ? discountOf(netCents, discount)
      : 0;
  return perMonth(netCents - off, interval);
}

export function revenueOf(
  subscriptions: readonly RevenueSubscription[],
  payments: readonly RevenuePayment[],
  now: Date
): Revenue {
  const paying = subscriptions.filter(
    ({ state }) => state === "active" || state === "pastDue"
  );
  const byPlan = new Map<string, { companies: number; cents: number }>();
  let monthly = 0;
  for (const subscription of paying) {
    const cents = monthlyNet(subscription, now);
    monthly += cents;
    const known = byPlan.get(subscription.planName);
    byPlan.set(subscription.planName, {
      companies: (known?.companies ?? 0) + 1,
      cents: (known?.cents ?? 0) + cents,
    });
  }

  const open = payments
    .filter(({ state }) => state === "open")
    .sort((a, b) => a.issuedAt.getTime() - b.issuedAt.getTime());

  // From the first of the month: the 31st has no month before it.
  const thisMonth = new Date(`${monthOf(now)}-01T12:00:00Z`);
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = monthOf(addIntervals(thisMonth, "month", index - 11));
    const isThen = (date: Date | null) => !!date && monthOf(date) === month;
    const paid = payments.filter(
      ({ state, paidAt }) => state === "paid" && isThen(paidAt)
    );
    return {
      month,
      netCents: sumCents(paid.map(({ netCents }) => netCents)),
      companies: new Set(paid.map(({ companyId }) => companyId)).size,
      started: subscriptions.filter(({ startedAt }) => isThen(startedAt))
        .length,
      ended: subscriptions.filter(
        ({ state, endedAt }) => state === "ended" && isThen(endedAt)
      ).length,
    };
  });

  return {
    monthlyCents: Math.round(monthly),
    running: paying.length,
    trials: subscriptions.filter(({ state }) => state === "trial").length,
    pastDue: subscriptions.filter(({ state }) => state === "pastDue").length,
    leaving: subscriptions
      .filter(
        ({ state, cancelAtPeriodEnd }) => isRunning(state) && cancelAtPeriodEnd
      )
      .map(({ companyId, companyName, planName, periodEnd, cancelReason }) => ({
        companyId,
        companyName,
        planName,
        day: periodEnd?.toISOString() ?? null,
        reason: cancelReason,
      })),
    open: open.map(({ companyId, companyName, text, grossCents, dueAt }) => ({
      companyId,
      companyName,
      text,
      grossCents,
      dueAt: dueAt?.toISOString() ?? null,
      isLate: !!dueAt && dueAt <= now,
    })),
    openCents: sumCents(open.map(({ grossCents }) => grossCents)),
    months,
    plans: Array.from(byPlan, ([planName, { companies, cents }]) => ({
      planName,
      companies,
      monthlyCents: Math.round(cents),
    })).sort((a, b) => b.monthlyCents - a.monthlyCents),
  };
}

/* ------------------------------------------------------------------ */
/* For Excel                                                            */
/* ------------------------------------------------------------------ */

const HEAD = [
  "Rechnungsdatum",
  "Firma",
  "Rechnungsnummer",
  "Wofür",
  "Netto",
  "Umsatzsteuer",
  "Brutto",
  "Hinweis zur Steuer",
  "Stand",
  "Fällig am",
  "Bezahlt am",
  "Bezahlt über",
];

const dayOf = (date: Date | null): string =>
  date ? formatDay(todayInVienna(date)) : "";
const amount = (cents: number): string =>
  (cents / 100).toFixed(2).replace(".", ",");

/** Every invoice, one per line, the oldest first. */
export const paymentsCsv = (payments: readonly RevenuePayment[]): string =>
  `\ufeff${[
    HEAD.join(";"),
    ...[...payments]
      .sort((a, b) => a.issuedAt.getTime() - b.issuedAt.getTime())
      .map((payment) =>
        [
          dayOf(payment.issuedAt),
          csvText(payment.companyName),
          csvText(payment.number),
          csvText(payment.text),
          amount(payment.netCents),
          amount(payment.taxCents),
          amount(payment.grossCents),
          csvText(payment.taxNote),
          PAYMENT_STATE_NAMES[payment.state],
          dayOf(payment.dueAt),
          dayOf(payment.paidAt),
          payment.isOnline ? "Stripe" : "Überweisung",
        ].join(";")
      ),
  ].join("\r\n")}\r\n`;
