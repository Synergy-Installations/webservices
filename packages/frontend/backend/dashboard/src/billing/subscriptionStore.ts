/**
 * The subscription of the company of the frame in the database. Server only.
 * What happens to it: subscriptionSync.ts and subscriptionActions.ts.
 */
import SubscriptionModel, {
  type SubscriptionInterface,
} from "../db/models/subscription";
import SubscriptionPayment, {
  type SubscriptionPaymentInterface,
} from "../db/models/subscriptionPayment";
import { runAsCompany } from "../platform/companyContext";
import type { FeatureConfig } from "../platform/features";
import { featureConfig } from "../platform/featureStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import { discountText } from "./coupons";
import { clearLimits } from "./limits";
import { connect } from "./planStore";
import { priceFrom } from "./plans";
import {
  isLocked,
  lockDate,
  type PaymentView,
  type SubscriptionView,
} from "./subscriptionRules";

export type StoredSubscription = Omit<
  SubscriptionInterface,
  keyof import("mongoose").Document
> & { _id: unknown };

export type BillingSettings = FeatureConfig<"subscriptions">;

/** Days, tax and texts as the operator set them. */
export const billingSettings = (): Promise<BillingSettings> =>
  runAsCompany(OPERATOR_ID, () => featureConfig("subscriptions"));

const read = () => SubscriptionModel.findOne({}).lean<StoredSubscription>();

/** Made on the first look, without a plan. */
export async function ownSubscription(): Promise<StoredSubscription> {
  await connect();
  const found = await read();
  if (found) return found;
  try {
    await SubscriptionModel.create({ freeSince: new Date() });
  } catch (error) {
    // Two first looks at once: it is there now.
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
  }
  const made = await read();
  if (!made) throw new Error("SUBSCRIPTION_NOT_SAVED");
  return made;
}

export type SubscriptionChange = Partial<
  Omit<StoredSubscription, "_id" | "tenantId" | "createdAt" | "updatedAt">
>;

/** Saves and returns it as it is now. */
export async function changeSubscription(
  change: SubscriptionChange,
  /** Only if this still holds. */
  only: Record<string, unknown> = {}
): Promise<{ subscription: StoredSubscription; isSaved: boolean }> {
  await ownSubscription();
  const saved = await SubscriptionModel.findOneAndUpdate(
    only,
    { $set: change },
    { new: true, runValidators: true }
  ).lean<StoredSubscription>();
  clearLimits();
  return saved
    ? { subscription: saved, isSaved: true }
    : { subscription: await ownSubscription(), isSaved: false };
}

/** After every try to change something at the payment service. */
export async function nextRevision(): Promise<void> {
  await SubscriptionModel.updateOne({}, { $inc: { revision: 1 } });
}

/** True only for the first who asks: then the mail goes out. */
export async function claimNotice(key: string): Promise<boolean> {
  const { modifiedCount } = await SubscriptionModel.updateOne(
    { notices: { $ne: key } },
    { $push: { notices: key } }
  );
  return modifiedCount === 1;
}

/** It did not go out: tried again the next time. */
export async function returnNotice(key: string): Promise<void> {
  const { notices } = await ownSubscription();
  await SubscriptionModel.updateOne(
    {},
    { $set: { notices: notices.filter((entry) => entry !== key) } }
  );
}

/* Payments --------------------------------------------------------- */

export type StoredPayment = Omit<
  SubscriptionPaymentInterface,
  keyof import("mongoose").Document
> & { _id: unknown; createdAt: Date };

/** The latest first. */
export const ownPayments = (limit = 60): Promise<StoredPayment[]> =>
  SubscriptionPayment.find({})
    .sort({ issuedAt: -1 })
    .limit(limit)
    .lean<StoredPayment[]>()
    .exec();

/** Adds an invoice, or brings its copy up to date. */
export async function savePayment(
  payment: Omit<StoredPayment, "_id" | "tenantId" | "createdAt" | "updatedAt">
): Promise<void> {
  const { invoiceId, ...rest } = payment;
  const save = () =>
    SubscriptionPayment.updateOne(
      { invoiceId },
      { $set: rest },
      { upsert: true }
    );
  try {
    await save();
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    await save();
  }
}

/* For the pages ---------------------------------------------------- */

const iso = (date: Date | null | undefined): string | null =>
  date ? new Date(date).toISOString() : null;

export function toSubscriptionView(
  subscription: StoredSubscription,
  settings: BillingSettings,
  now: Date
): SubscriptionView {
  const { discount, planned } = subscription;
  const price = priceFrom(
    subscription.baseCents,
    subscription.personCents,
    subscription.persons
  );
  return {
    state: subscription.state,
    payment: subscription.payment,
    mode: subscription.mode,
    planId: subscription.planId,
    planName: subscription.planName,
    interval: subscription.interval,
    ...price,
    discount:
      discount && (!discount.endsAt || discount.endsAt > now)
        ? {
            code: discount.code,
            text: `${discountText(discount)}${
              discount.endsAt
                ? ` bis ${formatDay(todayInVienna(discount.endsAt))}`
                : ""
            }`,
            endsAt: iso(discount.endsAt),
          }
        : null,
    trialEndsAt: iso(subscription.trialEndsAt),
    periodEnd: iso(subscription.periodEnd),
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    endedAt: iso(subscription.endedAt),
    pastDueSince: iso(subscription.pastDueSince),
    lockAt: iso(lockDate(subscription, settings)),
    isLocked: isLocked(subscription, settings, now),
    openInvoice: subscription.openInvoice,
    planned: planned && {
      planId: planned.planId,
      interval: planned.interval,
      persons: planned.persons,
      baseCents: planned.baseCents,
      personCents: planned.personCents,
      reason: planned.reason,
      at: new Date(planned.at).toISOString(),
    },
    paidWith: subscription.paidWith,
    startedAt: iso(subscription.startedAt),
  };
}

export const toPaymentView = (payment: StoredPayment): PaymentView => ({
  id: String(payment._id),
  number: payment.number,
  text: payment.text,
  state: payment.state,
  netCents: payment.netCents,
  taxCents: payment.taxCents,
  grossCents: payment.grossCents,
  createdAt: new Date(payment.issuedAt).toISOString(),
  dueAt: iso(payment.dueAt),
  paidAt: iso(payment.paidAt),
  url: payment.url,
  mode: payment.mode,
});
