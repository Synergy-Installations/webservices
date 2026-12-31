/**
 * What an admin of a company does with its subscription: choose, change,
 * cancel. In the frame of the company, server only; the routes look after
 * the rights and the change log.
 *
 * Each step asks for the state first, and each write at the payment service
 * has a key: clicking twice orders once.
 */
import { LEGAL_KINDS, legalNames, legalPath } from "../companies/legal";
import { acceptTexts, textsToAccept } from "../companies/legalStore";
import { findCompany } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { readText, todayInVienna } from "../platform/inputs";
import { type Coupon, couponProblem, couponText, discountOf } from "./coupons";
import { billingGateway } from "./currentGateway";
import { type BillingGateway, PaymentRefused } from "./gateway";
import { limitsOfPlan } from "./limits";
import type { Quote } from "./pages";
import {
  countCouponUse,
  findCoupon,
  findPlan,
  gatewayCoupon,
  gatewayItems,
} from "./planStore";
import {
  type BillingInterval,
  changeTiming,
  isOfferedTo,
  parseChoice,
  type Plan,
  type PlanChoice,
  type PlanPrice,
  priceFrom,
  priceOf,
} from "./plans";
import { type RoomUsage, tooMuchFor } from "./rooms";
import {
  addDays,
  addIntervals,
  isRunning,
  type PaymentWay,
  prorated,
} from "./subscriptionRules";
import { sendBillingMail } from "./subscriptionMail";
import {
  billingSettings,
  changeSubscription,
  nextRevision,
  type StoredSubscription,
  type SubscriptionChange,
} from "./subscriptionStore";
import {
  announcedFor,
  invoiceAmount,
  operatorUid,
  periodInvoiceId,
  periodText,
  type Settled,
  settleSubscription,
  toGatewayCustomer,
  writeInvoice,
} from "./subscriptionSync";
import {
  isInvoiceDataComplete,
  parseInvoiceData,
  taxFor,
  withTax,
} from "./vat";
import { checkUid } from "./vies";

/** It does not work, and `message` tells the person why. */
export class ActionRefused extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 409 | 503 = 409,
    /** At which field of the form. */
    readonly fields: Record<string, string> | null = null
  ) {
    super(message);
    this.name = "ActionRefused";
  }
}

const MEANWHILE =
  "Inzwischen hat sich etwas geändert. Bitte die Seite neu laden und noch einmal versuchen.";
export const NO_SERVICE =
  "Online bezahlen geht im Moment nicht. Bitte melden Sie sich bei uns.";

const netOf = ({ baseCents, personCents, persons }: StoredSubscription) =>
  priceFrom(baseCents, personCents, persons).netCents;

/**
 * Does choosing a plan mean ordering, not changing? Also from a free plan:
 * it runs by itself, and nobody knows yet how to pay.
 */
export const isOrder = (subscription: StoredSubscription): boolean =>
  !isRunning(subscription.state) ||
  (subscription.payment === "invoice" &&
    !subscription.mayPayByInvoice &&
    netOf(subscription) === 0);

/** The service this subscription runs at. */
async function gatewayOf(
  subscription: StoredSubscription
): Promise<BillingGateway> {
  const gateway = await billingGateway();
  if (!gateway || gateway.mode !== subscription.mode) {
    throw new ActionRefused(NO_SERVICE, 503);
  }
  return gateway;
}

/** Runs one change at the service; the next one gets another key. */
async function atService<T>(
  subscription: StoredSubscription,
  action: string,
  work: (key: string) => Promise<T>
): Promise<T> {
  const key = `${action}:${currentCompanyId()}:${subscription.revision}`;
  try {
    const result = await work(key);
    await nextRevision();
    return result;
  } catch (error) {
    // Answered as well: the next try is a new one. Without an answer the key
    // stays, so that nothing happens twice.
    if (error instanceof PaymentRefused) await nextRevision();
    throw error;
  }
}

/* Choosing --------------------------------------------------------- */

interface Choice extends PlanChoice {
  plan: Plan;
  price: PlanPrice;
}

/**
 * The choice with its price. Whoever stays with a plan keeps the price that
 * was agreed, also for more persons and if the plan is not offered any more.
 */
async function readChoice(
  body: unknown,
  subscription: StoredSubscription
): Promise<Choice> {
  const choice = parseChoice(body);
  const plan = choice && (await findPlan(choice.planId));
  if (!choice || !plan)
    throw new ActionRefused("Dieses Paket gibt es nicht.", 400);
  const isSame =
    isRunning(subscription.state) &&
    subscription.planId === plan.id &&
    subscription.interval === choice.interval;
  let price: PlanPrice | null;
  if (isSame) {
    const { baseCents } = subscription;
    const personCents =
      subscription.personCents ||
      (choice.interval === "year"
        ? plan.personYearCents
        : plan.personMonthCents);
    price =
      choice.persons > 0 && personCents === null
        ? null
        : priceFrom(baseCents, personCents ?? 0, choice.persons);
  } else {
    const company = await findCompany(currentCompanyId());
    if (!company || !isOfferedTo(plan, company.kind)) {
      throw new ActionRefused("Dieses Paket gibt es nicht mehr.");
    }
    price = priceOf(plan, choice);
  }
  if (!price) {
    throw new ActionRefused(
      choice.persons > 0
        ? "Zusätzliche Personen gibt es bei diesem Paket nicht."
        : "Dieses Paket gibt es so nicht."
    );
  }
  return { ...choice, plan, price };
}

async function readCoupon(code: unknown): Promise<Coupon | null> {
  if (!readText(code)) return null;
  const coupon = await findCoupon(code);
  const problem = couponProblem(coupon, todayInVienna());
  if (problem || !coupon) {
    const message = problem ?? "Diesen Gutschein gibt es nicht.";
    throw new ActionRefused(message, 400, { coupon: message });
  }
  return coupon;
}

async function tooMuchIn(choice: Choice): Promise<RoomUsage[]> {
  const { usedOfAll } = await import("./usage");
  const used = await usedOfAll();
  const limits = limitsOfPlan(choice.plan, choice.persons);
  return tooMuchFor(
    (Object.keys(used) as (keyof typeof used)[]).map((room) => ({
      room,
      used: used[room],
      most: null,
    })),
    limits
  );
}

/** What is to pay at once without a payment service, before tax. */
function invoicedNow(
  subscription: StoredSubscription,
  choice: Choice,
  now: Date
): number {
  const { periodStart, periodEnd, discount } = subscription;
  if (subscription.state === "trial" || !periodStart || !periodEnd) return 0;
  const due = prorated(
    {
      interval: subscription.interval,
      netCents: netOf(subscription),
      start: periodStart,
      end: periodEnd,
    },
    { interval: choice.interval, netCents: choice.price.netCents },
    now
  );
  // A fixed amount was taken off the invoice of the period already.
  return discount?.percent && (!discount.endsAt || now < discount.endsAt)
    ? due - discountOf(due, discount)
    : due;
}

const timingOf = (subscription: StoredSubscription, choice: Choice) =>
  changeTiming(
    { interval: subscription.interval, netCents: netOf(subscription) },
    { interval: choice.interval, netCents: choice.price.netCents },
    subscription.state === "trial"
  );

function refuseSame(subscription: StoredSubscription, choice: Choice): void {
  if (
    subscription.planId === choice.planId &&
    subscription.interval === choice.interval &&
    subscription.persons === choice.persons
  ) {
    throw new ActionRefused("Das ist schon Ihr Paket.");
  }
}

/** What it costs. Changes nothing. */
export async function quoteFor(body: Record<string, unknown>): Promise<Quote> {
  const { subscription, settings, now } = await settleSubscription();
  const choice = await readChoice(body, subscription);
  const tax = taxFor(
    subscription.invoiceData.country,
    subscription.uidCheck.state,
    settings
  );
  const shared = {
    interval: choice.interval,
    price: choice.price,
    tax,
    at: now.toISOString(),
    tooMuch: await tooMuchIn(choice),
  };
  if (isOrder(subscription)) {
    const coupon = await readCoupon(body.coupon);
    const off = coupon ? discountOf(choice.price.netCents, coupon) : 0;
    const amount = withTax(choice.price.netCents - off, tax.percent);
    const trialDays = subscription.hasHadTrial ? 0 : choice.plan.trialDays;
    return {
      ...shared,
      ...amount,
      timing: "order",
      discount: coupon && {
        code: coupon.code,
        text: couponText(coupon),
        cents: off,
      },
      trialDays,
      dueCents: trialDays > 0 ? 0 : amount.grossCents,
    };
  }
  refuseSame(subscription, choice);
  const timing = timingOf(subscription, choice);
  let dueCents = 0;
  if (timing === "now") {
    dueCents =
      subscription.payment === "invoice"
        ? withTax(invoicedNow(subscription, choice, now), tax.percent)
            .grossCents
        : await gatewayOf(subscription).then(async (gateway) => {
            const items = await itemsFor(gateway, choice);
            const { dueCents: due } = await gateway.previewChange(
              subscription.subscriptionId ?? "",
              items,
              now
            );
            return due;
          });
  }
  const at = timing === "now" ? now : (subscription.periodEnd ?? now);
  const price =
    timing === "now" ? choice.price : priceLater(subscription, choice, at);
  const { netCents, taxCents, grossCents } = invoiceAmount(
    subscription,
    price.netCents,
    settings,
    at
  );
  return {
    ...shared,
    price,
    netCents,
    taxCents,
    grossCents,
    timing,
    discount: null,
    trialDays: 0,
    dueCents,
    at: at.toISOString(),
  };
}

const itemsFor = (gateway: BillingGateway, choice: Choice) =>
  gatewayItems(gateway, choice.plan, {
    interval: choice.interval,
    persons: choice.persons,
    baseCents: choice.price.baseCents,
    personCents: choice.price.personCents,
  });

/* Ordering --------------------------------------------------------- */

export interface OrderInput {
  body: Record<string, unknown>;
  /** Who orders, Mongo `User._id`. */
  by: string;
  /** Page „Abo“, where the payment service sends the person back to. */
  returnUrl: string;
}

/** `url`: go there to pay. Null: it runs already. */
export async function orderPlan({
  body,
  by,
  returnUrl,
}: OrderInput): Promise<{ url: string | null; planName: string }> {
  const settled = await settleSubscription();
  const { subscription, settings, now } = settled;
  if (!isOrder(subscription)) {
    throw new ActionRefused("Es läuft schon ein Paket.");
  }
  const choice = await readChoice(body, subscription);
  const coupon = await readCoupon(body.coupon);
  if (!isInvoiceDataComplete(subscription.invoiceData)) {
    throw new ActionRefused(
      "Bitte zuerst die Daten für die Rechnung eintragen.",
      400
    );
  }
  if (body.accepted !== true) {
    throw new ActionRefused("Bitte bestätigen Sie die Bedingungen.", 400);
  }
  const texts = await textsToAccept();
  const version = legalNames(
    texts.map(({ kind, label }) => ({ name: LEGAL_KINDS[kind].name, label }))
  );
  if (readText(body.termsVersion) !== version) {
    throw new ActionRefused(
      "Die Bedingungen haben sich gerade geändert. Bitte die Seite neu laden und noch einmal lesen."
    );
  }
  const free = choice.price.netCents === 0;
  const way: PaymentWay = free || body.way === "invoice" ? "invoice" : "stripe";
  if (way === "invoice" && !free && !subscription.mayPayByInvoice) {
    throw new ActionRefused(
      "Auf Rechnung ist für Ihre Firma nicht freigeschaltet.",
      403
    );
  }

  const ordered: SubscriptionChange = {
    terms: {
      version,
      url: texts[0] ? legalPath(texts[0].kind, texts[0].id) : "",
      at: new Date(),
      by,
    },
    discount: coupon && {
      code: coupon.code,
      percent: coupon.percent,
      cents: coupon.cents,
      endsAt: coupon.months ? addIntervals(now, "month", coupon.months) : null,
    },
  };
  const trialDays = subscription.hasHadTrial ? 0 : choice.plan.trialDays;
  await acceptTexts(
    texts.map(({ id }) => id),
    by
  );

  if (way === "invoice") {
    await closeOpenCheckout(subscription);
    await startInvoiced(settled, choice, trialDays, ordered);
    if (coupon) await countCouponUse(coupon.code);
    return { url: null, planName: choice.plan.name };
  }

  const gateway = await billingGateway();
  if (!gateway) throw new ActionRefused(NO_SERVICE, 503);
  await closeOpenCheckout(subscription);
  const customerId = await gateway.saveCustomer(
    subscription.mode === gateway.mode ? subscription.customerId : null,
    toGatewayCustomer(subscription, settings)
  );
  const [items, couponId] = await Promise.all([
    itemsFor(gateway, choice),
    coupon ? gatewayCoupon(gateway, coupon) : null,
  ]);
  const checkout = await atService(subscription, "order", (key) =>
    gateway.startCheckout(
      {
        companyId: currentCompanyId(),
        customerId,
        items,
        taxPercent: settings.taxPercent,
        trialDays,
        needsPayment: settings.trialNeedsPayment,
        couponId,
        successUrl: `${returnUrl}?bezahlt=1`,
        cancelUrl: returnUrl,
      },
      key
    )
  );
  await changeSubscription({
    ...ordered,
    customerId,
    mode: gateway.mode,
    checkoutId: checkout.id,
  });
  return { url: checkout.url, planName: choice.plan.name };
}

/** Only one page to pay on at a time, or somebody pays twice. */
async function closeOpenCheckout(
  subscription: StoredSubscription
): Promise<void> {
  if (!subscription.checkoutId) return;
  const gateway = await billingGateway();
  if (!gateway || gateway.mode !== subscription.mode) return;
  if (await gateway.closeCheckout(subscription.checkoutId)) return;
  // Paid a moment ago, in another tab.
  await settleSubscription();
  throw new ActionRefused(
    "Ihre Bestellung ist schon da. Bitte die Seite neu laden."
  );
}

/** From now on „auf Rechnung“, without a payment service. */
export async function startInvoiced(
  { subscription, settings, now }: Settled,
  choice: Pick<Choice, "plan" | "interval" | "persons" | "price">,
  trialDays: number,
  more: SubscriptionChange = {}
): Promise<StoredSubscription> {
  const { plan, interval, persons, price } = choice;
  const trialEndsAt = trialDays > 0 ? addDays(now, trialDays) : null;
  const { subscription: saved, isSaved } = await changeSubscription(
    {
      discount: null,
      ...more,
      state: trialEndsAt ? "trial" : "active",
      payment: "invoice",
      mode: null,
      subscriptionId: null,
      checkoutId: null,
      planId: plan.id,
      planName: plan.name,
      interval,
      persons,
      baseCents: price.baseCents,
      personCents: price.personCents,
      planned: null,
      startedAt: now,
      anchor: now,
      trialEndsAt,
      periodStart: now,
      periodEnd: trialEndsAt ?? addIntervals(now, interval, 1),
      cancelAtPeriodEnd: false,
      cancelReason: "",
      cancelledAt: null,
      pastDueSince: null,
      endedAt: null,
      extraTimeUntil: null,
      hasHadTrial: subscription.hasHadTrial || !!trialEndsAt,
      openInvoice: null,
      paidWith: "",
      revision: subscription.revision + 1,
      syncedAt: null,
    },
    { revision: subscription.revision }
  );
  if (!isSaved) throw new ActionRefused(MEANWHILE);
  if (!trialEndsAt) {
    await writeInvoice({
      invoiceId: periodInvoiceId(now, now),
      text: periodText(plan.name, interval, now),
      planId: plan.id,
      issuedAt: now,
      dueAt: addDays(now, settings.paymentDueDays),
      ...invoiceAmount(saved, price.netCents, settings, now),
    });
  }
  return (await settleSubscription()).subscription;
}

/* Changing --------------------------------------------------------- */

/** How old an amount may be that somebody says yes to. */
const QUOTE_MINUTES = 60;

function readQuoteTime(value: unknown, now: Date): Date {
  const at = new Date(readText(value));
  const age = now.getTime() - at.getTime();
  // The clock of the service is not ours to the second.
  if (Number.isNaN(age) || age < -60_000 || age > QUOTE_MINUTES * 60_000) {
    throw new ActionRefused(
      "Der Betrag ist nicht mehr aktuell. Bitte noch einmal ansehen."
    );
  }
  return at;
}

/** What stays if the company changes its mind about everything else. */
const onlyAnnounced = ({ planned }: StoredSubscription) =>
  planned?.reason === "price" ? { ...planned, isScheduled: false } : null;

/**
 * The price from the next period on: if one was announced for that day, that
 * one. (One for a later day is forgotten then and has to be announced again.)
 */
function priceLater(
  subscription: StoredSubscription,
  choice: Choice,
  at: Date
): PlanPrice {
  const announced = announcedFor(subscription.planned, choice);
  return announced && announced.at <= at
    ? priceFrom(announced.baseCents, announced.personCents, choice.persons)
    : choice.price;
}

export interface Changed {
  /** Pay there first; until then the old plan runs on. */
  url: string | null;
  timing: "now" | "periodEnd";
  before: StoredSubscription;
  planName: string;
  price: PlanPrice;
  interval: BillingInterval;
}

export async function changePlan(
  body: Record<string, unknown>
): Promise<Changed> {
  const { subscription, settings, now } = await settleSubscription();
  if (isOrder(subscription)) {
    throw new ActionRefused("Im Moment läuft kein Paket.");
  }
  if (subscription.state === "pastDue") {
    throw new ActionRefused(
      "Es ist noch eine Zahlung offen. Bitte zuerst bezahlen, dann können Sie wechseln."
    );
  }
  if (subscription.cancelAtPeriodEnd) {
    throw new ActionRefused(
      "Ihr Paket ist gekündigt. Bitte zuerst die Kündigung zurücknehmen."
    );
  }
  const choice = await readChoice(body, subscription);
  refuseSame(subscription, choice);
  const timing = timingOf(subscription, choice);
  const result = {
    timing,
    before: subscription,
    planName: choice.plan.name,
    price: choice.price,
    interval: choice.interval,
  };
  // A new price was announced: that stays, whatever the company changes.
  const announced = announcedFor(subscription.planned, choice);
  const isAtService = subscription.payment === "stripe";
  const subscriptionId = subscription.subscriptionId ?? "";

  if (timing === "periodEnd") {
    const at = subscription.periodEnd ?? now;
    const { baseCents, personCents } = priceLater(subscription, choice, at);
    const next = {
      planId: choice.planId,
      interval: choice.interval,
      persons: choice.persons,
      baseCents,
      personCents,
    };
    if (isAtService) {
      const gateway = await gatewayOf(subscription);
      const items = await gatewayItems(gateway, choice.plan, next);
      await atService(subscription, "later", (key) =>
        gateway.changeAtPeriodEnd(subscriptionId, items, key)
      );
    }
    await changeSubscription({
      planned: { ...next, at, reason: "company", isScheduled: isAtService },
    });
    await settleSubscription();
    return { ...result, url: null };
  }

  const at = readQuoteTime(body.at, now);
  if (isAtService) {
    const gateway = await gatewayOf(subscription);
    const items = await itemsFor(gateway, choice);
    // Before: also if the payment is refused, nothing is planned there then.
    await changeSubscription({ planned: onlyAnnounced(subscription) });
    const { payUrl } = await atService(subscription, "now", (key) =>
      gateway.changeNow(subscriptionId, items, at, key)
    );
    await settleSubscription();
    return { ...result, url: payUrl };
  }

  const net = invoicedNow(subscription, choice, at);
  const isNewRhythm =
    choice.interval !== subscription.interval && subscription.state !== "trial";
  const { subscription: saved, isSaved } = await changeSubscription(
    {
      planId: choice.planId,
      planName: choice.plan.name,
      interval: choice.interval,
      persons: choice.persons,
      baseCents: choice.price.baseCents,
      personCents: choice.price.personCents,
      planned: announced,
      ...(isNewRhythm
        ? {
            anchor: at,
            periodStart: at,
            periodEnd: addIntervals(at, choice.interval, 1),
          }
        : {}),
      revision: subscription.revision + 1,
    },
    { revision: subscription.revision }
  );
  if (!isSaved) throw new ActionRefused(MEANWHILE);
  await writeInvoice({
    invoiceId: `change:${currentCompanyId()}:${saved.revision}`,
    text: `Wechsel zu Paket ${choice.plan.name}`,
    planId: choice.planId,
    issuedAt: at,
    dueAt: addDays(at, settings.paymentDueDays),
    // The voucher is in there already.
    ...invoiceAmount({ ...saved, discount: null }, net, settings, at),
  });
  await settleSubscription();
  return { ...result, url: null };
}

/** Forgets the change for the end of the period. */
export async function dropPlannedChange(): Promise<StoredSubscription> {
  const { subscription } = await settleSubscription();
  if (subscription.planned?.reason !== "company") {
    throw new ActionRefused("Es ist kein Wechsel geplant.");
  }
  if (subscription.payment === "stripe") {
    const gateway = await gatewayOf(subscription);
    await atService(subscription, "drop", (key) =>
      gateway.dropPlannedChange(subscription.subscriptionId ?? "", key)
    );
  }
  await changeSubscription({ planned: null });
  return (await settleSubscription()).subscription;
}

/* Cancelling ------------------------------------------------------- */

const endOf = (subscription: StoredSubscription): Date | null =>
  subscription.state === "trial"
    ? subscription.trialEndsAt
    : subscription.periodEnd;

/** At the end of what is paid. One click, no questions. */
export async function cancelSubscription(
  reason: unknown
): Promise<StoredSubscription> {
  const { subscription, now } = await settleSubscription();
  if (!isRunning(subscription.state)) {
    throw new ActionRefused("Im Moment läuft kein Paket.");
  }
  if (subscription.cancelAtPeriodEnd) {
    throw new ActionRefused("Ihr Paket ist schon gekündigt.");
  }
  if (subscription.payment === "stripe") {
    const gateway = await gatewayOf(subscription);
    await atService(subscription, "cancel", (key) =>
      gateway.setCancelAtPeriodEnd(subscription.subscriptionId ?? "", true, key)
    );
  }
  await changeSubscription({
    cancelAtPeriodEnd: true,
    cancelReason: readText(reason).slice(0, 500),
    cancelledAt: now,
    planned: onlyAnnounced(subscription),
  });
  const { subscription: saved } = await settleSubscription();
  await sendBillingMail("cancelled", `cancelled:${now.toISOString()}`, saved, {
    day: endOf(saved),
  });
  return saved;
}

export async function undoCancel(): Promise<StoredSubscription> {
  const { subscription } = await settleSubscription();
  if (!isRunning(subscription.state) || !subscription.cancelAtPeriodEnd) {
    throw new ActionRefused("Es gibt keine Kündigung zum Zurücknehmen.");
  }
  if (subscription.payment === "stripe") {
    const gateway = await gatewayOf(subscription);
    await atService(subscription, "keep", (key) =>
      gateway.setCancelAtPeriodEnd(
        subscription.subscriptionId ?? "",
        false,
        key
      )
    );
  }
  await changeSubscription({
    cancelAtPeriodEnd: false,
    cancelReason: "",
    cancelledAt: null,
  });
  return (await settleSubscription()).subscription;
}

/* Invoice data ----------------------------------------------------- */

export async function saveInvoiceData(body: unknown): Promise<{
  before: StoredSubscription;
  after: StoredSubscription;
}> {
  const parsed = parseInvoiceData(body);
  if ("errors" in parsed) {
    throw new ActionRefused(
      "Bitte die markierten Felder ansehen.",
      400,
      parsed.errors as Record<string, string>
    );
  }
  const { subscription: before } = await settleSubscription();
  const { value } = parsed;
  const isChecked =
    before.uidCheck.uid === value.uid &&
    before.invoiceData.country === value.country &&
    before.uidCheck.state !== "pending";
  const uidCheck = isChecked
    ? before.uidCheck
    : await checkUid(value.country, value.uid, await operatorUid());
  const { subscription: after } = await changeSubscription({
    invoiceData: value,
    uidCheck,
  });
  const gateway = await billingGateway();
  if (after.customerId && gateway && gateway.mode === after.mode) {
    await gateway.saveCustomer(
      after.customerId,
      toGatewayCustomer(after, await billingSettings())
    );
  }
  return { before, after };
}

/** The page of the payment service with invoices and the way of paying. */
export async function openPortal(returnUrl: string): Promise<string> {
  const { subscription } = await settleSubscription();
  if (!subscription.customerId) {
    throw new ActionRefused("Es gibt noch keine Rechnungen.");
  }
  return (await gatewayOf(subscription)).openPortal(
    subscription.customerId,
    returnUrl
  );
}
