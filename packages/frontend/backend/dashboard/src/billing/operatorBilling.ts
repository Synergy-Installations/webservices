/**
 * What the operator sees and does with the subscriptions of all companies.
 * Server only, the routes look after the rights and the change log. Reads
 * everything at once, but changes each company in its own frame.
 */
import BillingEvent from "../db/models/billingEvent";
import SubscriptionModel from "../db/models/subscription";
import SubscriptionPayment from "../db/models/subscriptionPayment";
import { missingForSubscriptions } from "../companies/legalStore";
import { type CompanyDetails, listCompanies } from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import type { CompanySummary } from "../platform/companyRules";
import { isDayKey, isDocumentId, readText } from "../platform/inputs";
import { isOperatorId } from "../platform/tenant";
import {
  billingGateway,
  gatewayProblem,
  isWebhookReady,
} from "./currentGateway";
import { areSubscriptionsOn } from "./limits";
import type {
  PlansPage,
  RevenuePage,
  SubscriptionDetails,
  SubscriptionRow,
  SubscriptionsOverview,
} from "./pages";
import { connect, findPlan, listCoupons, listPlans } from "./planStore";
import {
  parseChoice,
  type Plan,
  priceFrom,
  priceOf,
  PLAN_LIMITS,
} from "./plans";
import { revenueOf, type RevenuePayment } from "./revenue";
import { ActionRefused, startInvoiced } from "./subscriptionActions";
import { sendBillingMail } from "./subscriptionMail";
import {
  addDays,
  addIntervals,
  isLocked,
  isRunning,
  lockDate,
  type PaymentState,
} from "./subscriptionRules";
import {
  billingSettings,
  type BillingSettings,
  changeSubscription,
  nextRevision,
  ownPayments,
  ownSubscription,
  type StoredPayment,
  type StoredSubscription,
  toPaymentView,
  toSubscriptionView,
} from "./subscriptionStore";
import { settleSubscription } from "./subscriptionSync";
import { taxFor } from "./vat";
import { daysWithoutPlan, signUpDays } from "./withoutPlan";

const iso = (date: Date | null | undefined) =>
  date ? new Date(date).toISOString() : null;

async function everySubscription(): Promise<Map<string, StoredSubscription>> {
  await connect();
  const docs = await acrossCompanies("subscriptions", () =>
    SubscriptionModel.find({}).lean<StoredSubscription[]>()
  );
  return new Map(docs.map((doc) => [doc.tenantId, doc]));
}

/** Another price than the plan has today, in the same rhythm. */
function hasOldPrice(
  subscription: StoredSubscription,
  plan: Plan | undefined
): boolean {
  if (!plan || !isRunning(subscription.state)) return false;
  const today = priceOf(plan, subscription);
  const { planned, baseCents, personCents, persons } = subscription;
  if (planned?.reason === "price") return false;
  return (
    !!today &&
    today.netCents !== priceFrom(baseCents, personCents, persons).netCents
  );
}

const toRow = (
  company: CompanySummary,
  subscription: StoredSubscription,
  plan: Plan | undefined,
  settings: BillingSettings,
  now: Date
): SubscriptionRow => ({
  company: {
    id: company.id,
    name: company.name,
    kind: company.kind,
    state: company.state,
  },
  subscription: toSubscriptionView(subscription, settings, now),
  hasOldPrice: hasOldPrice(subscription, plan),
  mayPayByInvoice: subscription.mayPayByInvoice,
  extraTimeUntil: iso(subscription.extraTimeUntil),
  cancelReason: subscription.cancelReason,
  settledAt: iso(subscription.settledAt),
});

/** A company nobody looked at the subscription of yet. */
const blank = (): StoredSubscription =>
  new SubscriptionModel({}).toObject() as unknown as StoredSubscription;

interface Rules {
  settings: BillingSettings;
  signUpDays: number;
}

async function loadRules(): Promise<Rules> {
  const [settings, days] = await Promise.all([billingSettings(), signUpDays()]);
  return { settings, signUpDays: days };
}

/** The rules as they count for this company, see withoutPlan.ts. */
const settingsFor = (
  company: CompanyDetails,
  plans: readonly Plan[],
  { settings, signUpDays: days }: Rules
): BillingSettings => ({
  ...settings,
  freeDays: daysWithoutPlan(company, plans, {
    freeDays: settings.freeDays,
    signUpDays: days,
  }).freeDays,
});

/* Page „Abos“ ------------------------------------------------------ */

export async function subscriptionsOverview(
  now = new Date()
): Promise<SubscriptionsOverview> {
  const [companies, subscriptions, plans, rules, gateway, lastEvent] =
    await Promise.all([
      listCompanies(),
      everySubscription(),
      listPlans(),
      loadRules(),
      billingGateway(),
      BillingEvent.findOne({}, "createdAt")
        .sort({ createdAt: -1 })
        .lean<{ createdAt: Date }>(),
    ]);
  const planOf = new Map(plans.map((plan) => [plan.id, plan]));
  const rows = companies
    .filter(({ id }) => !isOperatorId(id))
    .map((company) => {
      const subscription = subscriptions.get(company.id) ?? blank();
      return toRow(
        company,
        subscription,
        planOf.get(subscription.planId ?? ""),
        settingsFor(company, plans, rules),
        now
      );
    });
  const missingTerms = await missingForSubscriptions();
  const runs = rows.flatMap(({ settledAt }) => settledAt ?? []).sort();
  return {
    rows,
    mode: gateway?.mode ?? null,
    problem: gatewayProblem()?.message ?? null,
    isWebhookReady: gateway?.mode === "simulated" || isWebhookReady(),
    missingTerms,
    lastRunAt: runs.at(-1) ?? null,
    lastEventAt: iso(lastEvent?.createdAt),
  };
}

/** What the operator sees about the subscription in lists of companies. */
export interface CompanyPlan {
  /** Name of the plan that runs; null if there is none. */
  plan: string | null;
  /** Only without one, and only if that ends some day. */
  withoutPlan: {
    /** From then on the company can only read. */
    lockAt: string;
    isLocked: boolean;
    /** As the operator put it off, see `saveAgreement`. */
    extraTimeUntil: string | null;
  } | null;
}

/** id → what runs there. Empty while „Abos“ is switched off. */
export async function companyPlans(
  companies: readonly CompanyDetails[],
  now = new Date()
): Promise<Record<string, CompanyPlan>> {
  if (!(await areSubscriptionsOn())) return {};
  const [subscriptions, plans, rules] = await Promise.all([
    everySubscription(),
    listPlans(),
    loadRules(),
  ]);
  return Object.fromEntries(
    companies.flatMap((company): [string, CompanyPlan][] => {
      const subscription = subscriptions.get(company.id);
      if (!subscription || isOperatorId(company.id)) return [];
      if (isRunning(subscription.state)) {
        return [
          [company.id, { plan: subscription.planName, withoutPlan: null }],
        ];
      }
      const settings = settingsFor(company, plans, rules);
      const lockAt = iso(lockDate(subscription, settings));
      return [
        [
          company.id,
          {
            plan: null,
            withoutPlan: lockAt
              ? {
                  lockAt,
                  isLocked: isLocked(subscription, settings, now),
                  extraTimeUntil: iso(subscription.extraTimeUntil),
                }
              : null,
          },
        ],
      ];
    })
  );
}

/** In the frame of the company. */
export async function subscriptionDetails(
  company: CompanySummary
): Promise<SubscriptionDetails> {
  const { subscription, settings, now } = await settleSubscription();
  const [plans, payments] = await Promise.all([listPlans(), ownPayments()]);
  return {
    row: toRow(
      company,
      subscription,
      plans.find(({ id }) => id === subscription.planId),
      settings,
      now
    ),
    payments: payments.map(toPaymentView),
    invoiceData: subscription.invoiceData,
    uidCheck: subscription.uidCheck,
    tax: taxFor(
      subscription.invoiceData.country,
      subscription.uidCheck.state,
      settings
    ),
    terms: subscription.terms && {
      ...subscription.terms,
      at: new Date(subscription.terms.at).toISOString(),
    },
    plans,
  };
}

export async function plansPage(): Promise<PlansPage> {
  const [plans, coupons, subscriptions, settings] = await Promise.all([
    listPlans(),
    listCoupons(),
    everySubscription(),
    billingSettings(),
  ]);
  const running = Array.from(subscriptions.values()).filter(({ state }) =>
    isRunning(state)
  );
  return {
    plans: plans.map((plan) => {
      const own = running.filter(({ planId }) => planId === plan.id);
      return {
        ...plan,
        companies: own.length,
        oldPrices: own.filter((entry) => hasOldPrice(entry, plan)).length,
      };
    }),
    coupons,
    noticeDays: settings.noticeDays,
  };
}

/** Somebody has it, had it or is about to: then it stays. */
export async function isPlanUsed(planId: string): Promise<boolean> {
  await connect();
  const [subscription, payment] = await acrossCompanies("subscriptions", () =>
    Promise.all([
      SubscriptionModel.findOne(
        { $or: [{ planId }, { "planned.planId": planId }] },
        "_id"
      ).lean(),
      SubscriptionPayment.findOne({ planId }, "_id").lean(),
    ])
  );
  return !!subscription || !!payment;
}

/* One company, in its frame ---------------------------------------- */

const WRONG_DAY = "Bitte einen Tag wählen.";

/** Auf Rechnung or not, and more time before it becomes read-only. */
export async function saveAgreement(body: Record<string, unknown>): Promise<{
  before: StoredSubscription;
  after: StoredSubscription;
}> {
  const before = await ownSubscription();
  const day = body.extraTimeUntil;
  if (day !== undefined && day !== null && day !== "" && !isDayKey(day)) {
    throw new ActionRefused(WRONG_DAY, 400, { extraTimeUntil: WRONG_DAY });
  }
  await changeSubscription({
    ...(typeof body.mayPayByInvoice === "boolean"
      ? { mayPayByInvoice: body.mayPayByInvoice }
      : {}),
    ...(day !== undefined
      ? {
          // To the end of that day, everywhere in Austria.
          extraTimeUntil: day ? new Date(`${day}T22:59:59Z`) : null,
        }
      : {}),
  });
  const { subscription: after } = await settleSubscription();
  return { before, after };
}

/** Starts a plan „auf Rechnung“, also at a price that was agreed. */
export async function startAgreed(
  body: Record<string, unknown>
): Promise<StoredSubscription> {
  const settled = await settleSubscription();
  if (isRunning(settled.subscription.state)) {
    throw new ActionRefused(
      "Es läuft schon ein Paket. Bitte zuerst dieses beenden."
    );
  }
  const choice = parseChoice(body);
  const plan = choice && (await findPlan(choice.planId));
  if (!choice || !plan) {
    throw new ActionRefused("Bitte ein Paket wählen.", 400, {
      planId: "Bitte ein Paket wählen.",
    });
  }
  const usual = priceOf(plan, choice);
  const readCents = (key: string, standard: number | null) => {
    const value = body[key];
    if (value === undefined || value === null || value === "") {
      if (standard !== null) return standard;
    } else if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 100_000_000
    ) {
      return value;
    }
    const message = "Bitte einen Betrag eintragen, z. B. 12,50.";
    throw new ActionRefused(message, 400, { [key]: message });
  };
  const days = body.trialDays === undefined ? plan.trialDays : body.trialDays;
  if (
    typeof days !== "number" ||
    !Number.isInteger(days) ||
    days < 0 ||
    days > PLAN_LIMITS.trialDays
  ) {
    const message = `Bitte 0 bis ${PLAN_LIMITS.trialDays} Tage eintragen.`;
    throw new ActionRefused(message, 400, { trialDays: message });
  }
  const price = priceFrom(
    readCents("baseCents", usual?.baseCents ?? null),
    choice.persons > 0
      ? readCents("personCents", usual?.personCents ?? null)
      : 0,
    choice.persons
  );
  await changeSubscription({ mayPayByInvoice: true });
  return startInvoiced(settled, { ...choice, plan, price }, days);
}

/** Ends it today. The company can read and export from then on. */
export async function endSubscription(): Promise<StoredSubscription> {
  const { subscription, now } = await settleSubscription();
  if (!isRunning(subscription.state)) {
    throw new ActionRefused("Im Moment läuft kein Paket.");
  }
  if (subscription.payment === "stripe") {
    const gateway = await billingGateway();
    if (!gateway || gateway.mode !== subscription.mode) {
      throw new ActionRefused(
        "Dieses Abo läuft über ein anderes Konto bei Stripe und kann hier nicht beendet werden."
      );
    }
    await gateway.cancelNow(
      subscription.subscriptionId ?? "",
      `end:${subscription.tenantId}:${subscription.revision}`
    );
    await nextRevision();
  } else {
    await changeSubscription({ state: "ended", endedAt: now, planned: null });
  }
  return (await settleSubscription()).subscription;
}

/** The payment of an invoice came, or it was cancelled. */
export async function markPayment(
  paymentId: string,
  body: Record<string, unknown>
): Promise<{ before: StoredPayment; after: StoredPayment }> {
  const state = body.state as PaymentState;
  if (!["open", "paid", "void"].includes(state)) {
    throw new ActionRefused("Bitte den Stand wählen.", 400);
  }
  if (!isDocumentId(paymentId)) {
    throw new ActionRefused("Diese Rechnung gibt es nicht.");
  }
  if (state === "paid" && !isDayKey(body.paidOn)) {
    throw new ActionRefused(WRONG_DAY, 400, { paidOn: WRONG_DAY });
  }
  await connect();
  const before = await SubscriptionPayment.findOneAndUpdate(
    // Those at Stripe are only a copy.
    { _id: paymentId, mode: null },
    {
      $set: {
        state,
        number: readText(body.number).slice(0, 60),
        paidAt:
          state === "paid"
            ? new Date(`${String(body.paidOn)}T12:00:00Z`)
            : null,
      },
    },
    { new: false, runValidators: true }
  ).lean<StoredPayment>();
  if (!before) throw new ActionRefused("Diese Rechnung gibt es nicht.");
  await settleSubscription();
  const after = (await ownPayments(200)).find(
    ({ _id }) => String(_id) === paymentId
  );
  return { before, after: after ?? before };
}

/* New prices for those who have the plan already ------------------- */

/** The first day a period starts after the time of notice. */
export function firstPeriodAfter(
  periodEnd: Date,
  anchor: Date | null,
  interval: StoredSubscription["interval"],
  earliest: Date
): Date {
  if (!anchor || anchor > periodEnd) anchor = periodEnd;
  for (let count = 0; count < 1200; count++) {
    const start = addIntervals(anchor, interval, count);
    if (start >= periodEnd && start >= earliest) return start;
  }
  return periodEnd;
}

/**
 * Tells everybody with this plan about the price of today and moves them on
 * after the time of notice. Leaves out who cancelled, who changes to another
 * plan anyway and who pays this price already.
 */
export async function announceNewPrice(plan: Plan): Promise<{
  companies: string[];
}> {
  const settings = await billingSettings();
  const candidates = Array.from(await everySubscription()).filter(
    ([, subscription]) =>
      subscription.planId === plan.id &&
      hasOldPrice(subscription, plan) &&
      !subscription.cancelAtPeriodEnd &&
      !subscription.planned
  );
  const companies: string[] = [];
  for (const [companyId] of candidates) {
    await runAsCompany(companyId, async () => {
      const { subscription, now } = await settleSubscription();
      const { periodEnd, interval, persons } = subscription;
      const price = priceOf(plan, { interval, persons });
      if (
        !price ||
        !periodEnd ||
        !hasOldPrice(subscription, plan) ||
        subscription.cancelAtPeriodEnd ||
        subscription.planned
      ) {
        return;
      }
      const at = firstPeriodAfter(
        periodEnd,
        subscription.anchor,
        interval,
        addDays(now, settings.noticeDays)
      );
      const { subscription: saved } = await changeSubscription({
        planned: {
          planId: plan.id,
          interval,
          persons,
          baseCents: price.baseCents,
          personCents:
            (interval === "year"
              ? plan.personYearCents
              : plan.personMonthCents) ?? 0,
          at,
          reason: "price",
          isScheduled: false,
        },
      });
      await sendBillingMail(
        "newPrice",
        `newPrice:${at.toISOString()}:${price.netCents}`,
        saved,
        { day: at, price: { netCents: price.netCents, interval } }
      );
      // Known at the payment service at once, if it is the next period.
      await settleSubscription({ daily: true });
      companies.push(companyId);
    });
  }
  return { companies };
}

/* Page „Umsatz“ ---------------------------------------------------- */

async function everyPayment(): Promise<RevenuePayment[]> {
  const [companies, gateway] = await Promise.all([
    listCompanies(),
    billingGateway(),
  ]);
  const names = new Map(companies.map(({ id, name }) => [id, name]));
  const payments = await acrossCompanies("subscriptions", () =>
    // Money that only exists while testing never counts on the website.
    SubscriptionPayment.find({ mode: { $in: [gateway?.mode ?? null, null] } })
      .sort({ issuedAt: -1 })
      .lean<StoredPayment[]>()
  );
  return payments.map((payment) => ({
    companyId: payment.tenantId,
    companyName: names.get(payment.tenantId) ?? "",
    number: payment.number,
    text: payment.text,
    state: payment.state,
    netCents: payment.netCents,
    taxCents: payment.taxCents,
    grossCents: payment.grossCents,
    taxNote: payment.taxNote,
    issuedAt: new Date(payment.issuedAt),
    dueAt: payment.dueAt && new Date(payment.dueAt),
    paidAt: payment.paidAt && new Date(payment.paidAt),
    isOnline: payment.mode !== null,
  }));
}

export async function revenuePage(now = new Date()): Promise<RevenuePage> {
  const [subscriptions, payments, companies, gateway] = await Promise.all([
    everySubscription(),
    everyPayment(),
    listCompanies(),
    billingGateway(),
  ]);
  const names = new Map(companies.map(({ id, name }) => [id, name]));
  const mode = gateway?.mode ?? null;
  return {
    ...revenueOf(
      Array.from(subscriptions)
        .filter(([, { mode: own }]) => own === null || own === mode)
        .map(([companyId, subscription]) => ({
          ...subscription,
          companyId,
          companyName: names.get(companyId) ?? "",
          periodEnd:
            subscription.state === "trial"
              ? subscription.trialEndsAt
              : subscription.periodEnd,
        })),
      payments,
      now
    ),
    mode,
  };
}

export const paymentsForExport = everyPayment;
