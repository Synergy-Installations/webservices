/**
 * A payment service that only pretends: no money, no other company, nothing
 * leaves this computer. For development and tests, so that everything can be
 * clicked through, also a payment that fails and months that pass.
 * currentGateway.ts never chooses it on the website.
 *
 * Everything about a company is one document in its own frame. Prices and
 * coupons carry their values in the id.
 */
import { randomUUID } from "node:crypto";
import SimulatedAccount from "../db/models/simulatedAccount";
import { sumCents, timesCents } from "../platform/money";
import { discountOf } from "./coupons";
import {
  BadSignature,
  type BillingGateway,
  type CheckoutInput,
  type GatewayCustomer,
  type GatewayInvoice,
  type GatewayItem,
  PaymentRefused,
} from "./gateway";
import type { BillingInterval } from "./plans";
import {
  addDays,
  addIntervals,
  type Ledger,
  moveOn,
  prorated,
} from "./subscriptionRules";
import { withTax } from "./vat";

interface Items {
  planId: string;
  interval: BillingInterval;
  persons: number;
  baseCents: number;
  personCents: number;
}

interface SimulatedSubscription extends Ledger, Items {
  id: string;
  startedAt: Date;
  taxPercent: number;
  couponId: string | null;
  planned: Items | null;
}

interface SimulatedData {
  /** Days the time was moved forward. */
  days: number;
  paymentsWork: boolean;
  customerId: string;
  customer: GatewayCustomer;
  checkout:
    | (CheckoutInput & { id: string; state: "open" | "done" | "expired" })
    | null;
  subscription: SimulatedSubscription | null;
  invoices: GatewayInvoice[];
}

async function read(): Promise<SimulatedData | null> {
  const doc = await SimulatedAccount.findOne({}).lean<{
    data: SimulatedData;
  }>();
  return doc?.data ?? null;
}

async function write(data: SimulatedData): Promise<void> {
  await SimulatedAccount.updateOne({}, { $set: { data } }, { upsert: true });
}

async function need(): Promise<SimulatedData> {
  const data = await read();
  if (!data) throw new Error("Simulated: no such customer");
  return data;
}

const nowOf = (data: SimulatedData): Date => addDays(new Date(), data.days);

/* Ids -------------------------------------------------------------- */

const priceIdOf = (
  planId: string,
  slot: string,
  interval: string,
  cents: number
) => ["simprice", planId, slot, interval, cents].join("_");

function readItems(items: readonly GatewayItem[]): Items {
  const parts = items.map(({ priceId, quantity }) => {
    const [, planId, slot, interval, cents] = priceId.split("_");
    return { planId, slot, interval, cents: Number(cents), quantity };
  });
  const base = parts.find(({ slot }) => slot === "base");
  const person = parts.find(({ slot }) => slot === "person");
  if (!base) throw new Error("Simulated: no plan");
  return {
    planId: base.planId,
    interval: base.interval as BillingInterval,
    persons: person?.quantity ?? 0,
    baseCents: base.cents,
    personCents: person?.cents ?? 0,
  };
}

const netOf = ({ baseCents, personCents, persons }: Items): number =>
  sumCents([baseCents, timesCents(personCents, persons)]);

const itemsOf = (value: Items): Items => ({
  planId: value.planId,
  interval: value.interval,
  persons: value.persons,
  baseCents: value.baseCents,
  personCents: value.personCents,
});

/* Invoices and time ------------------------------------------------ */

function issue(
  data: SimulatedData,
  subscription: SimulatedSubscription,
  netCents: number,
  at: Date,
  text: string
): void {
  const [, percent, cents, months] = subscription.couponId?.split("_") ?? [];
  const isReduced =
    !!subscription.couponId &&
    (!months ||
      at < addIntervals(subscription.startedAt, "month", Number(months)));
  const net = isReduced
    ? netCents -
      discountOf(netCents, {
        percent: percent ? Number(percent) : null,
        cents: cents ? Number(cents) : null,
      })
    : netCents;
  if (net <= 0) return;
  const id = `siminvoice_${randomUUID()}`;
  data.invoices.unshift({
    id,
    number: `TEST-${String(data.invoices.length + 1).padStart(4, "0")}`,
    text,
    state: data.paymentsWork ? "paid" : "open",
    ...withTax(net, data.customer.isTaxed ? subscription.taxPercent : 0),
    issuedAt: at,
    dueAt: null,
    paidAt: data.paymentsWork ? at : null,
    url: data.paymentsWork ? null : `/dashboard/testzahlung?rechnung=${id}`,
  });
}

/** Brings the subscription to its today. */
function runTime(data: SimulatedData): void {
  if (!data.subscription) return;
  const { ledger } = moveOn(
    data.subscription,
    nowOf(data),
    (current, start) => {
      const next = { ...current, ...(current.planned ?? {}), planned: null };
      if (next.interval !== current.interval) next.anchor = start;
      issue(data, next, netOf(next), start, "Paket, laufende Rechnung");
      return next;
    }
  );
  const isOpen = data.invoices.some(({ state }) => state === "open");
  data.subscription =
    ledger.state === "active" || ledger.state === "pastDue"
      ? { ...ledger, state: isOpen ? "pastDue" : "active" }
      : ledger;
}

async function change<T>(work: (data: SimulatedData) => T): Promise<T> {
  const data = await need();
  runTime(data);
  const result = work(data);
  await write(data);
  return result;
}

const running = (data: SimulatedData, id: string): SimulatedSubscription => {
  if (data.subscription?.id !== id) {
    throw new Error("Simulated: no such subscription");
  }
  return data.subscription;
};

const dueNow = (
  data: SimulatedData,
  subscription: SimulatedSubscription,
  items: readonly GatewayItem[],
  at: Date
): number => {
  const { periodStart, periodEnd } = subscription;
  if (subscription.state === "trial" || !periodStart || !periodEnd) return 0;
  const next = readItems(items);
  return prorated(
    {
      interval: subscription.interval,
      netCents: netOf(subscription),
      start: periodStart,
      end: periodEnd,
    },
    { interval: next.interval, netCents: netOf(next) },
    at
  );
};

/* What the test page does ------------------------------------------ */

export interface SimulationView {
  /** What the pretended page of the service asks for. */
  open: {
    kind: "checkout" | "invoice";
    grossCents: number;
    trialDays: number;
  } | null;
  successUrl: string;
  cancelUrl: string;
  today: string;
  paymentsWork: boolean;
  hasSubscription: boolean;
}

export async function readSimulation(): Promise<SimulationView | null> {
  const data = await read();
  if (!data) return null;
  const checkout = data.checkout?.state === "open" ? data.checkout : null;
  const invoice = data.invoices.find(({ state }) => state === "open");
  return {
    open: checkout
      ? {
          kind: "checkout",
          grossCents: withTax(
            netOf(readItems(checkout.items)),
            data.customer.isTaxed ? checkout.taxPercent : 0
          ).grossCents,
          trialDays: checkout.trialDays,
        }
      : invoice
        ? { kind: "invoice", grossCents: invoice.grossCents, trialDays: 0 }
        : null,
    successUrl: data.checkout?.successUrl ?? "",
    cancelUrl: data.checkout?.cancelUrl ?? "",
    today: nowOf(data).toISOString(),
    paymentsWork: data.paymentsWork,
    hasSubscription: !!data.subscription,
  };
}

/**
 * „Zahlung gelingt“ or „schlägt fehl“: finishes what is open, and the
 * payments after it go the same way.
 */
export const simulatePayment = (works: boolean): Promise<void> =>
  change((data) => {
    data.paymentsWork = works;
    const { checkout } = data;
    if (checkout?.state === "open") {
      // As at Stripe: a refused card leaves the page open.
      if (!works) return;
      const now = nowOf(data);
      const items = readItems(checkout.items);
      const trialEndsAt =
        checkout.trialDays > 0 ? addDays(now, checkout.trialDays) : null;
      const subscription: SimulatedSubscription = {
        ...items,
        id: `simsub_${randomUUID()}`,
        state: trialEndsAt ? "trial" : "active",
        startedAt: now,
        anchor: now,
        trialEndsAt,
        periodStart: now,
        periodEnd: trialEndsAt ?? addIntervals(now, items.interval, 1),
        cancelAtPeriodEnd: false,
        endedAt: null,
        taxPercent: checkout.taxPercent,
        couponId: checkout.couponId,
        planned: null,
      };
      if (!trialEndsAt) {
        issue(data, subscription, netOf(items), now, "Paket, erste Rechnung");
      }
      checkout.state = "done";
      data.subscription = subscription;
      return;
    }
    if (works) {
      for (const invoice of data.invoices) {
        if (invoice.state !== "open") continue;
        invoice.state = "paid";
        invoice.paidAt = nowOf(data);
        invoice.url = null;
      }
    }
    runTime(data);
  });

export const simulateDays = (days: number): Promise<void> =>
  change((data) => {
    data.days += days;
    runTime(data);
  });

/* The service ------------------------------------------------------ */

export const simulatedGateway: BillingGateway = {
  mode: "simulated",

  hasPrice: async (priceId) => priceId.startsWith("simprice_"),
  createPrice: async ({ planId, slot, interval, cents }) =>
    priceIdOf(planId, slot, interval, cents),
  hasCoupon: async (couponId) => couponId.startsWith("simcoupon_"),
  createCoupon: async (_code, { percent, cents, months }) =>
    ["simcoupon", percent ?? "", cents ?? "", months ?? ""].join("_"),

  async saveCustomer(_id, customer) {
    const data = await read();
    const customerId = data?.customerId ?? `simcustomer_${randomUUID()}`;
    await write(
      data
        ? { ...data, customer }
        : {
            days: 0,
            paymentsWork: true,
            customerId,
            customer,
            checkout: null,
            subscription: null,
            invoices: [],
          }
    );
    return customerId;
  },

  startCheckout: (input) =>
    change((data) => {
      const id = `simcheckout_${randomUUID()}`;
      data.checkout = { ...input, items: [...input.items], id, state: "open" };
      return { id, url: `/dashboard/testzahlung?sitzung=${id}` };
    }),
  async readCheckout(id) {
    const data = await read();
    if (data?.checkout?.id !== id) return null;
    return {
      state: data.checkout.state,
      customerId: data.customerId,
      subscriptionId:
        data.checkout.state === "done" ? (data.subscription?.id ?? null) : null,
    };
  },
  closeCheckout: (id) =>
    change(({ checkout }) => {
      if (checkout?.id !== id) return true;
      if (checkout.state === "done") return false;
      checkout.state = "expired";
      return true;
    }),

  async readSubscription(id) {
    const known = await read();
    if (known?.subscription?.id !== id) return null;
    return change((data) => {
      const subscription = running(data, id);
      const open = data.invoices.find(({ state }) => state === "open");
      return {
        ...itemsOf(subscription),
        id,
        customerId: data.customerId,
        state: subscription.state,
        startedAt: subscription.startedAt,
        trialEndsAt: subscription.trialEndsAt,
        periodStart: subscription.periodStart,
        periodEnd: subscription.periodEnd,
        cancelAtPeriodEnd:
          subscription.state !== "ended" && subscription.cancelAtPeriodEnd,
        endedAt: subscription.endedAt,
        planned:
          subscription.planned && subscription.periodEnd
            ? { ...subscription.planned, at: subscription.periodEnd }
            : null,
        openInvoice: open
          ? { url: open.url, grossCents: open.grossCents, since: open.issuedAt }
          : null,
        hasPendingChange: false,
        paidWith: "Karte •••• 0000",
        taxPercent: subscription.taxPercent,
        now: nowOf(data),
      };
    });
  },
  listInvoices: async () => (await read())?.invoices ?? [],

  previewChange: (id, items, at) =>
    change((data) => {
      const subscription = running(data, id);
      const { grossCents, taxCents } = withTax(
        dueNow(data, subscription, items, at),
        data.customer.isTaxed ? subscription.taxPercent : 0
      );
      return { dueCents: grossCents, taxCents };
    }),
  changeNow: (id, items, at) =>
    change((data) => {
      const subscription = running(data, id);
      const next = readItems(items);
      const due = dueNow(data, subscription, items, at);
      if (due > 0 && !data.paymentsWork) {
        throw new PaymentRefused(
          "Die Zahlung wurde abgelehnt. Bitte eine andere Zahlungsart hinterlegen."
        );
      }
      const changed: SimulatedSubscription = {
        ...subscription,
        ...next,
        planned: null,
      };
      if (
        subscription.state !== "trial" &&
        next.interval !== subscription.interval
      ) {
        changed.anchor = at;
        changed.periodStart = at;
        changed.periodEnd = addIntervals(at, next.interval, 1);
      }
      if (due > 0) issue(data, changed, due, at, "Paketwechsel");
      data.subscription = changed;
      return { payUrl: null };
    }),
  changeAtPeriodEnd: (id, items) =>
    change((data) => {
      running(data, id).planned = readItems(items);
    }),
  dropPlannedChange: (id) =>
    change((data) => {
      running(data, id).planned = null;
    }),
  setCancelAtPeriodEnd: (id, cancel) =>
    change((data) => {
      const subscription = running(data, id);
      subscription.cancelAtPeriodEnd = cancel;
      if (cancel) subscription.planned = null;
    }),
  cancelNow: (id) =>
    change((data) => {
      const subscription = running(data, id);
      if (subscription.state === "ended") return;
      subscription.state = "ended";
      subscription.endedAt = nowOf(data);
    }),
  setTaxPercent: (id, percent) =>
    change((data) => {
      running(data, id).taxPercent = percent;
    }),

  openPortal: async () => "/dashboard/testzahlung",
  readEvent: async () => {
    throw new BadSignature();
  },
  listEvents: async () => [],
};
