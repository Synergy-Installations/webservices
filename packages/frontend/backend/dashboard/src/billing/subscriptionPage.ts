/** Everything the page „Abo“ of a company shows. In its frame, server only. */
import { legalNames } from "../companies/legal";
import { textsToAccept, toLinks } from "../companies/legalStore";
import { findCompany } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { OPERATOR_ORIGIN } from "../platform/companyIdentity";
import { loadCompany } from "../platform/companyStore";
import { billingGateway } from "./currentGateway";
import { limitsOfPlan, UNLIMITED } from "./limits";
import type { SubscriptionPage } from "./pages";
import { findPlan, offeredPlans } from "./planStore";
import { ownLentPlan } from "./withoutPlan";
import { type RoomUsage, ROOM_KEYS } from "./rooms";
import { isOrder } from "./subscriptionActions";
import { isRunning } from "./subscriptionRules";
import {
  ownPayments,
  type StoredSubscription,
  toPaymentView,
  toSubscriptionView,
} from "./subscriptionStore";
import { settleSubscription } from "./subscriptionSync";
import { usedOfAll } from "./usage";
import { type InvoiceData, readUid, taxFor } from "./vat";

/** The letterhead fills in the form the first time. */
async function invoiceDataOf({
  invoiceData,
}: StoredSubscription): Promise<InvoiceData> {
  if (invoiceData.company) return invoiceData;
  const company = await loadCompany();
  return {
    ...invoiceData,
    company: company.name,
    street: company.street,
    postalCode: company.postalCode,
    city: company.city,
    uid: readUid(company.uid),
    email: company.email,
  };
}

export async function subscriptionPage(
  requestOrigin = OPERATOR_ORIGIN
): Promise<SubscriptionPage> {
  const { subscription, settings, now } = await settleSubscription();
  const company = await findCompany(currentCompanyId());
  const hasPlan = subscription.state !== "none";
  const [plan, plans, used, payments, invoiceData, gateway, lent] =
    await Promise.all([
      findPlan(subscription.planId),
      offeredPlans(company?.kind ?? ""),
      usedOfAll(),
      ownPayments(24),
      invoiceDataOf(subscription),
      billingGateway(),
      hasPlan ? null : ownLentPlan(),
    ]);
  const links = toLinks(await textsToAccept(), requestOrigin);
  const counts = hasPlan ? plan : lent;
  const limits = counts
    ? limitsOfPlan(counts, hasPlan ? subscription.persons : 0)
    : UNLIMITED;
  const usage: RoomUsage[] = ROOM_KEYS.map((room) => ({
    room,
    used: used[room],
    most: limits[room],
  }));
  const isAtService =
    !!gateway &&
    subscription.mode === gateway.mode &&
    (subscription.payment === "stripe" || !isRunning(subscription.state));
  return {
    subscription: toSubscriptionView(subscription, settings, now),
    plan,
    lentPlanName: lent?.name ?? null,
    plans,
    isOrder: isOrder(subscription),
    usage,
    warnPercent: settings.warnPercent,
    payments: payments.map(toPaymentView),
    invoiceData,
    isInvoiceDataSaved: !!subscription.invoiceData.company,
    uidCheck: subscription.uidCheck,
    tax: taxFor(
      subscription.invoiceData.country,
      subscription.uidCheck.state,
      settings
    ),
    ways: { stripe: !!gateway, invoice: subscription.mayPayByInvoice },
    mode: gateway?.mode ?? null,
    hasPortal: isAtService && !!subscription.subscriptionId,
    terms: { version: legalNames(links), links },
    mayTry: !subscription.hasHadTrial,
    trialNeedsPayment: settings.trialNeedsPayment,
    noticeDays: settings.noticeDays,
  };
}
