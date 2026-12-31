/**
 * Brings the subscription of the company of the frame up to date: asks the
 * payment service, moves invoiced periods on, sends the mail that is due and
 * lets the company work or only read. Server only.
 *
 * Always the same way, whoever calls: the webhook, somebody who comes back
 * from paying, the page „Abo“ and the daily run. So it does not matter in
 * which order the messages of the service arrive, or if one never does.
 */
import CompanyModel, { type CompanyInterface } from "../db/models/company";
import SubscriptionPayment from "../db/models/subscriptionPayment";
import { clearCompanyCache, findCompanyDetails } from "../platform/companies";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { loadCompany } from "../platform/companyStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { discountOf } from "./coupons";
import { billingGateway } from "./currentGateway";
import type { BillingGateway, GatewayCustomer } from "./gateway";
import {
  countCouponUse,
  findPlan,
  gatewayItems,
  offeredPlans,
} from "./planStore";
import { type BillingInterval, priceFrom } from "./plans";
import {
  addDays,
  isLocked,
  isRunning,
  type Ledger,
  lockDate,
  moveOn,
  noticeFor,
} from "./subscriptionRules";
import { sendBillingMail, tellOperator } from "./subscriptionMail";
import {
  billingSettings,
  type BillingSettings,
  changeSubscription,
  ownPayments,
  ownSubscription,
  savePayment,
  type StoredSubscription,
  type SubscriptionChange,
} from "./subscriptionStore";
import { isTaxed, taxFor, withTax } from "./vat";
import { checkUid } from "./vies";
import { daysWithoutPlan, signUpDays } from "./withoutPlan";

/* What the payment service needs to know ---------------------------- */

export function toGatewayCustomer(
  subscription: StoredSubscription,
  settings: BillingSettings
): GatewayCustomer {
  const { invoiceData } = subscription;
  const { kind, note } = taxOfSubscription(subscription, settings);
  return {
    companyId: currentCompanyId(),
    name: invoiceData.company,
    email: invoiceData.email,
    street: invoiceData.street,
    postalCode: invoiceData.postalCode,
    city: invoiceData.city,
    country: invoiceData.country,
    uid: invoiceData.uid,
    isTaxed: isTaxed(kind),
    isReverseCharge: kind === "reverseCharge",
    note,
  };
}

/** The own UID of the operator, as proof that it asked. */
export const operatorUid = (): Promise<string> =>
  runAsCompany(OPERATOR_ID, async () =>
    (await loadCompany()).uid.toUpperCase().replace(/[^A-Z0-9]/g, "")
  );

const taxOfSubscription = (
  { invoiceData, uidCheck }: StoredSubscription,
  settings: BillingSettings
) => taxFor(invoiceData.country, uidCheck.state, settings);

/* Reading from the payment service --------------------------------- */

/** Somebody finished paying: from now on there is a subscription. */
async function finishCheckout(
  subscription: StoredSubscription,
  gateway: BillingGateway
): Promise<StoredSubscription> {
  const { checkoutId } = subscription;
  if (!checkoutId) return subscription;
  const checkout = await gateway.readCheckout(checkoutId);
  if (checkout?.state === "open") return subscription;
  if (checkout?.state !== "done" || !checkout.subscriptionId) {
    return (await changeSubscription({ checkoutId: null }, { checkoutId }))
      .subscription;
  }
  const { subscription: saved, isSaved } = await changeSubscription(
    {
      checkoutId: null,
      subscriptionId: checkout.subscriptionId,
      customerId: checkout.customerId ?? subscription.customerId,
      payment: "stripe",
      mode: gateway.mode,
      cancelReason: "",
      cancelledAt: null,
      extraTimeUntil: null,
      // Of a subscription before this one.
      syncedAt: null,
    },
    { checkoutId }
  );
  if (isSaved && saved.discount) await countCouponUse(saved.discount.code);
  return saved;
}

/**
 * A new price that was announced, for the persons there are now. Null if the
 * plan is another one by now: then it runs at a price of today anyway.
 */
export const announcedFor = (
  planned: StoredSubscription["planned"],
  now: { planId: string | null; interval: BillingInterval; persons: number }
): StoredSubscription["planned"] =>
  planned?.reason === "price" &&
  planned.planId === now.planId &&
  planned.interval === now.interval
    ? { ...planned, persons: now.persons, isScheduled: false }
    : null;

/** Copies what the service says. Returns its today. */
async function pull(
  subscription: StoredSubscription,
  gateway: BillingGateway,
  settings: BillingSettings
): Promise<{ subscription: StoredSubscription; now: Date } | null> {
  const { subscriptionId } = subscription;
  if (!subscriptionId) return null;
  const askedAt = new Date();
  const remote = await gateway.readSubscription(subscriptionId);
  if (!remote) {
    // Another account or a sandbox that is gone. Nobody loses anything
    // because of a wrong key: the last known state stays.
    console.error("SUBSCRIPTION_UNKNOWN_AT_SERVICE", currentCompanyId());
    return null;
  }
  const plan =
    remote.planId && remote.planId !== subscription.planId
      ? await findPlan(remote.planId)
      : null;
  const waiting = subscription.planned;
  const change: SubscriptionChange = {
    state: remote.state,
    customerId: remote.customerId,
    ...(plan ? { planId: plan.id, planName: plan.name } : {}),
    interval: remote.interval,
    persons: remote.persons,
    baseCents: remote.baseCents,
    personCents: remote.personCents,
    startedAt: remote.startedAt,
    trialEndsAt: remote.trialEndsAt,
    hasHadTrial: subscription.hasHadTrial || !!remote.trialEndsAt,
    periodStart: remote.periodStart,
    periodEnd: remote.periodEnd,
    cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
    endedAt: remote.endedAt,
    pastDueSince:
      remote.state === "pastDue"
        ? ((subscription.state === "pastDue"
            ? subscription.pastDueSince
            : null) ??
          remote.openInvoice?.since ??
          remote.now)
        : null,
    openInvoice: remote.openInvoice && {
      url: remote.openInvoice.url,
      grossCents: remote.openInvoice.grossCents,
    },
    planned: remote.planned
      ? {
          ...remote.planned,
          reason: waiting?.reason ?? "company",
          isScheduled: true,
        }
      : waiting && !waiting.isScheduled && remote.state !== "ended"
        ? announcedFor(waiting, remote)
        : null,
    paidWith: remote.paidWith,
    syncedAt: askedAt,
  };
  // Two messages at once: the one that asked later wins.
  const { subscription: saved } = await changeSubscription(change, {
    subscriptionId,
    $or: [{ syncedAt: null }, { syncedAt: { $lte: askedAt } }],
  });
  const { note } = taxOfSubscription(saved, settings);
  for (const invoice of await gateway.listInvoices(remote.customerId)) {
    const { id, ...values } = invoice;
    await savePayment({
      ...values,
      invoiceId: id,
      mode: gateway.mode,
      planId: saved.planId,
      taxNote: values.taxCents === 0 ? note : "",
    });
  }
  return { subscription: saved, now: remote.now };
}

/** New prices, tax and UID: what only has to happen now and then. */
async function catchUp(
  subscription: StoredSubscription,
  gateway: BillingGateway,
  settings: BillingSettings,
  now: Date
): Promise<StoredSubscription> {
  const { subscriptionId, planned, revision, periodEnd } = subscription;
  if (!subscriptionId || !isRunning(subscription.state)) return subscription;
  if (
    planned &&
    !planned.isScheduled &&
    periodEnd &&
    periodEnd >= planned.at &&
    periodEnd > now &&
    !subscription.cancelAtPeriodEnd
  ) {
    const plan = await findPlan(planned.planId);
    if (plan) {
      await gateway.changeAtPeriodEnd(
        subscriptionId,
        await gatewayItems(gateway, plan, planned),
        `price:${subscriptionId}:${revision}`
      );
      return (
        await changeSubscription({
          planned: { ...planned, at: periodEnd, isScheduled: true },
          revision: revision + 1,
        })
      ).subscription;
    }
  }
  if (!planned) {
    const remote = await gateway.readSubscription(subscriptionId);
    if (
      remote?.taxPercent != null &&
      remote.taxPercent !== settings.taxPercent
    ) {
      await gateway.setTaxPercent(
        subscriptionId,
        settings.taxPercent,
        `tax:${subscriptionId}:${revision}`
      );
    }
  }
  return subscription;
}

/** VIES was busy when the number was entered. */
async function checkUidAgain(
  subscription: StoredSubscription,
  settings: BillingSettings
): Promise<StoredSubscription> {
  const { invoiceData, uidCheck } = subscription;
  if (uidCheck.state !== "pending") return subscription;
  const checked = await checkUid(
    invoiceData.country,
    invoiceData.uid,
    await operatorUid()
  );
  if (checked.state === "pending") return subscription;
  const { subscription: saved } = await changeSubscription(
    { uidCheck: checked },
    { "uidCheck.uid": uidCheck.uid }
  );
  const gateway = await billingGateway();
  if (saved.customerId && gateway && gateway.mode === saved.mode) {
    await gateway.saveCustomer(
      saved.customerId,
      toGatewayCustomer(saved, settings)
    );
  }
  return saved;
}

/* Auf Rechnung ------------------------------------------------------ */

type InvoicedLedger = Ledger & {
  plan: Pick<
    StoredSubscription,
    "planId" | "planName" | "persons" | "baseCents" | "personCents"
  >;
  planned: StoredSubscription["planned"];
};

/** What an invoice of this company costs, with voucher and tax. */
export function invoiceAmount(
  subscription: StoredSubscription,
  netCents: number,
  settings: BillingSettings,
  at: Date
) {
  const { discount } = subscription;
  const counts = discount && (!discount.endsAt || at < discount.endsAt);
  const { percent, note } = taxOfSubscription(subscription, settings);
  return {
    ...withTax(
      counts ? netCents - discountOf(netCents, discount) : netCents,
      percent
    ),
    taxNote: note,
  };
}

async function moveInvoicedOn(
  subscription: StoredSubscription,
  settings: BillingSettings,
  now: Date
): Promise<StoredSubscription> {
  const askedAt = new Date();
  const names = new Map<string, string>();
  if (subscription.planned) {
    const plan = await findPlan(subscription.planned.planId);
    if (plan) names.set(plan.id, plan.name);
  }
  const start: InvoicedLedger = {
    state: subscription.state,
    interval: subscription.interval,
    anchor: subscription.anchor ?? subscription.startedAt ?? now,
    trialEndsAt: subscription.trialEndsAt,
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    endedAt: subscription.endedAt,
    plan: subscription,
    planned: subscription.planned,
  };
  const { ledger, begun } = moveOn(start, now, (current, at) => {
    const { planned } = current;
    if (!planned || planned.at > at) return current;
    return {
      ...current,
      interval: planned.interval,
      anchor: planned.interval === current.interval ? current.anchor : at,
      plan: {
        planId: planned.planId,
        planName: names.get(planned.planId) ?? current.plan.planName,
        persons: planned.persons,
        baseCents: planned.baseCents,
        personCents: planned.personCents,
      },
      planned: null,
    };
  });

  for (const { period, ledger: then } of begun) {
    const { baseCents, personCents, persons, planId, planName } = then.plan;
    const amount = invoiceAmount(
      subscription,
      priceFrom(baseCents, personCents, persons).netCents,
      settings,
      period.start
    );
    await writeInvoice({
      invoiceId: periodInvoiceId(subscription.startedAt, period.start),
      text: periodText(planName, then.interval, period.start),
      planId,
      issuedAt: period.start,
      dueAt: addDays(period.start, settings.paymentDueDays),
      ...amount,
    });
  }

  // Not of a subscription before this one: what is open there stays in the
  // list, but does not stop a new start.
  const since = subscription.startedAt ?? now;
  const late = (await ownPayments(200))
    .filter(
      ({ state, mode, issuedAt, dueAt }) =>
        state === "open" &&
        mode === null &&
        issuedAt >= since &&
        !!dueAt &&
        dueAt <= now
    )
    .at(-1);
  const { planId, planName, persons, baseCents, personCents } = ledger.plan;
  const change: SubscriptionChange = {
    interval: ledger.interval,
    anchor: ledger.anchor,
    periodStart: ledger.periodStart,
    periodEnd: ledger.periodEnd,
    endedAt: ledger.endedAt,
    planned: ledger.state === "ended" ? null : ledger.planned,
    planId,
    planName,
    persons,
    baseCents,
    personCents,
    state:
      ledger.state === "active" || ledger.state === "pastDue"
        ? late
          ? "pastDue"
          : "active"
        : ledger.state,
    pastDueSince: late && ledger.state !== "ended" ? late.dueAt : null,
    openInvoice: late ? { url: null, grossCents: late.grossCents } : null,
    syncedAt: askedAt,
  };
  return (
    await changeSubscription(change, {
      payment: "invoice",
      revision: subscription.revision,
      $or: [{ syncedAt: null }, { syncedAt: { $lte: askedAt } }],
    })
  ).subscription;
}

/** The same period of the same subscription only once. */
export const periodInvoiceId = (startedAt: Date | null, start: Date): string =>
  `period:${startedAt?.getTime() ?? 0}:${todayInVienna(start)}`;

export const periodText = (
  planName: string,
  interval: BillingInterval,
  start: Date
): string => {
  const day = formatDay(todayInVienna(start));
  return interval === "year"
    ? `Paket ${planName}, ein Jahr ab ${day}`
    : `Paket ${planName}, ein Monat ab ${day}`;
};

/**
 * An amount the operator writes an invoice about; the one that is there
 * already stays as it is. Tells the operator, who has to send it.
 */
export async function writeInvoice(
  payment: Pick<
    Parameters<typeof savePayment>[0],
    | "invoiceId"
    | "text"
    | "planId"
    | "issuedAt"
    | "dueAt"
    | "netCents"
    | "taxCents"
    | "grossCents"
    | "taxNote"
  >
): Promise<void> {
  if (payment.grossCents <= 0) return;
  try {
    await SubscriptionPayment.create({ ...payment, state: "open", mode: null });
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    return;
  }
  await tellOperator(payment);
}

/* What the company may do ------------------------------------------- */

/**
 * Read-only or not. Never touches a company the operator closed or locked:
 * only what this locked, this opens again.
 */
async function applyAccess(
  subscription: StoredSubscription,
  settings: BillingSettings,
  now: Date
): Promise<{ subscription: StoredSubscription; isOpenAgain: boolean }> {
  const companyId = currentCompanyId();
  const company = await CompanyModel.findById(
    companyId,
    "state"
  ).lean<CompanyInterface>();
  const shouldLock = isLocked(subscription, settings, now);
  if (shouldLock && company?.state === "active") {
    await CompanyModel.updateOne(
      { _id: companyId, state: "active" },
      { $set: { state: "readOnly" } }
    );
    clearCompanyCache();
    return {
      ...(await changeSubscription({ lockedAt: now })),
      isOpenAgain: false,
    };
  }
  if (!shouldLock && subscription.lockedAt) {
    await unlock(companyId);
    return {
      ...(await changeSubscription({ lockedAt: null })),
      isOpenAgain: true,
    };
  }
  return { subscription, isOpenAgain: false };
}

async function unlock(companyId: string): Promise<void> {
  await CompanyModel.updateOne(
    { _id: companyId, state: "readOnly" },
    { $set: { state: "active" } }
  );
  clearCompanyCache();
}

/** „Abos“ was switched off: nobody stays locked because of money. */
export async function releaseSubscription(): Promise<void> {
  if (isOperatorId(currentCompanyId())) return;
  const subscription = await ownSubscription();
  if (subscription.lockedAt) await unlock(currentCompanyId());
  if (subscription.lockedAt || subscription.freeSince) {
    // The free days count anew when it is switched on again.
    await changeSubscription({ lockedAt: null, freeSince: null });
  }
}

/**
 * How long this company may go on without a plan (see withoutPlan.ts), and
 * from when on that counts.
 */
async function withoutPlan(
  subscription: StoredSubscription,
  settings: BillingSettings,
  now: Date
): Promise<{ subscription: StoredSubscription; settings: BillingSettings }> {
  if (subscription.state !== "none") return { subscription, settings };
  const company = await findCompanyDetails(currentCompanyId());
  const { freeDays, hasBegun } = daysWithoutPlan(
    company,
    company?.signedUp ? await offeredPlans(company.kind) : [],
    { freeDays: settings.freeDays, signUpDays: await signUpDays() }
  );
  const freeSince = hasBegun ? (subscription.freeSince ?? now) : null;
  return {
    subscription:
      freeSince?.getTime() === subscription.freeSince?.getTime()
        ? subscription
        : (await changeSubscription({ freeSince })).subscription,
    settings: { ...settings, freeDays },
  };
}

/* All of it --------------------------------------------------------- */

export interface Settled {
  subscription: StoredSubscription;
  settings: BillingSettings;
  now: Date;
}

/**
 * Only while „Abos“ is switched on (`areSubscriptionsOn`), and not for the
 * operator, who pays nobody. `daily`: also what may wait.
 * `today` is for tests; the payment service may live in another day too.
 */
export async function settleSubscription({
  daily = false,
  today = new Date(),
}: { daily?: boolean; today?: Date } = {}): Promise<Settled> {
  if (isOperatorId(currentCompanyId())) {
    throw new Error("The operator has no subscription");
  }
  let settings = await billingSettings();
  const gateway = await billingGateway();
  let subscription = await ownSubscription();
  let now = today;

  if (gateway && subscription.checkoutId) {
    subscription = await finishCheckout(subscription, gateway);
  }
  if (daily) subscription = await checkUidAgain(subscription, settings);

  if (subscription.payment === "stripe") {
    if (gateway && gateway.mode === subscription.mode) {
      const pulled = await pull(subscription, gateway, settings);
      if (pulled) ({ subscription, now } = pulled);
      if (pulled && daily) {
        subscription = await catchUp(subscription, gateway, settings, now);
      }
    }
  } else if (
    subscription.payment === "invoice" &&
    isRunning(subscription.state)
  ) {
    subscription = await moveInvoicedOn(subscription, settings, now);
  }
  ({ subscription, settings } = await withoutPlan(subscription, settings, now));

  const access = await applyAccess(subscription, settings, now);
  subscription = access.subscription;
  if (access.isOpenAgain && isRunning(subscription.state)) {
    await sendBillingMail(
      "activeAgain",
      `activeAgain:${now.toISOString()}`,
      subscription,
      { day: null }
    );
  }
  const notice = noticeFor(subscription, settings, now);
  if (notice) {
    await sendBillingMail(notice.kind, notice.key, subscription, {
      day:
        notice.kind === "trialEnds"
          ? subscription.trialEndsAt
          : lockDate(subscription, settings),
    });
  }
  if (daily) await changeSubscription({ settledAt: new Date() });
  return { subscription: await ownSubscription(), settings, now };
}
