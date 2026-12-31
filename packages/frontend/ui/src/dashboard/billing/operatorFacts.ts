/** One line about the subscription of a company, for the operator. Pure. */
import type { SubscriptionRow } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import { priceText } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { isRunning } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { dayText } from "./texts";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

export function factsOf(
  {
    subscription,
    hasOldPrice,
  }: Pick<SubscriptionRow, "subscription" | "hasOldPrice">,
  t: Translate = asWritten
): string[] {
  const { state, planned, openInvoice, isLocked } = subscription;
  const runs = isRunning(state);
  const ours = [
    runs &&
      (subscription.netCents
        ? priceText(subscription.netCents, subscription.interval)
        : "kostenlos"),
    runs &&
      subscription.payment === "invoice" &&
      subscription.netCents &&
      "auf Rechnung",
    hasOldPrice && "alter Preis",
    subscription.cancelAtPeriodEnd && runs
      ? `endet am ${dayText(state === "trial" ? subscription.trialEndsAt : subscription.periodEnd)}`
      : state === "trial"
        ? `Probezeit bis ${dayText(subscription.trialEndsAt)}`
        : state === "active" &&
          `nächste Rechnung am ${dayText(subscription.periodEnd)}`,
    state === "ended" &&
      `${subscription.planName} bis ${dayText(subscription.endedAt)}`,
    openInvoice && `offen: ${formatCents(openInvoice.grossCents)}`,
    planned &&
      !subscription.cancelAtPeriodEnd &&
      (planned.reason === "price"
        ? `neuer Preis ab ${dayText(planned.at)}`
        : `Wechsel ab ${dayText(planned.at)}`),
    isLocked
      ? "nur lesen"
      : subscription.lockAt && `nur lesen ab ${dayText(subscription.lockAt)}`,
  ].flatMap((text) => (text ? [t(text)] : []));
  return runs ? [subscription.planName, ...ours] : ours;
}

/** Who needs a look first: money open, then whoever leaves, then by name. */
export const inUrgentOrder = (
  rows: readonly SubscriptionRow[]
): SubscriptionRow[] => {
  const rank = ({ subscription }: SubscriptionRow) =>
    subscription.state === "pastDue"
      ? 0
      : subscription.cancelAtPeriodEnd
        ? 1
        : isRunning(subscription.state)
          ? 2
          : 3;
  return [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) || a.company.name.localeCompare(b.company.name, "de")
  );
};
