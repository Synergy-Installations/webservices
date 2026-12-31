/** Sentences about a subscription. Pure. */
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  STATE_NAMES,
  type SubscriptionView,
} from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import type { StatusTone } from "../shared/page/StatusBadge";

/** ISO date and time → „05.01.2027“, as it is in Austria. */
export const dayText = (iso: string | null): string =>
  iso ? formatDay(todayInVienna(new Date(iso))) : "";

export const stateTone = ({
  state,
  isLocked,
  cancelAtPeriodEnd,
}: Pick<
  SubscriptionView,
  "state" | "isLocked" | "cancelAtPeriodEnd"
>): StatusTone =>
  isLocked || state === "pastDue"
    ? "warning"
    : cancelAtPeriodEnd || state === "none" || state === "ended"
      ? "neutral"
      : state === "trial"
        ? "info"
        : "success";

export const stateName = ({
  state,
  cancelAtPeriodEnd,
}: Pick<SubscriptionView, "state" | "cancelAtPeriodEnd">): string =>
  cancelAtPeriodEnd && state !== "ended" ? "Gekündigt" : STATE_NAMES[state];

const READS_ONLY = "Im Moment kann nur gelesen werden.";

/** Where the subscription stands and what happens next, in a sentence or two. */
export function statusSentence(
  subscription: SubscriptionView,
  /** Without a plan: whose limits count until there is one. */
  lentPlanName: string | null = null
): string {
  const { state, isLocked, cancelAtPeriodEnd } = subscription;
  const lock = dayText(subscription.lockAt);
  switch (state) {
    case "none":
      return isLocked
        ? `Ihnen fehlt ein Paket. ${READS_ONLY} Sobald Sie eines wählen, geht es sofort weiter. Aufträge anderer Firmen können Sie auch so erledigen.`
        : [
            "Sie haben noch kein Paket.",
            lock
              ? `Bis ${lock} geht es auch ohne, danach können Sie nur noch lesen.`
              : "Im Moment geht es auch ohne.",
            ...(lentPlanName
              ? [`Bis dahin gelten die Grenzen von „${lentPlanName}“.`]
              : []),
          ].join(" ");
    case "trial":
      return cancelAtPeriodEnd
        ? `Die Probezeit endet am ${dayText(subscription.trialEndsAt)}. Danach kostet Sie nichts.`
        : `Probezeit bis ${dayText(subscription.trialEndsAt)}. Danach läuft das Paket weiter und wird bezahlt.`;
    case "active":
      return cancelAtPeriodEnd
        ? `Läuft noch bis ${dayText(subscription.periodEnd)}. Danach kann nur noch gelesen werden.`
        : `Nächste Rechnung am ${dayText(subscription.periodEnd)}.`;
    case "pastDue":
      return isLocked
        ? `Eine Zahlung ist offen. ${READS_ONLY} Sobald bezahlt ist, geht es sofort weiter.`
        : `Eine Zahlung ist offen. Ab ${lock} kann nur noch gelesen werden.`;
    case "ended":
      return isLocked
        ? `Beendet am ${dayText(subscription.endedAt)}. ${READS_ONLY} Ihre Daten sind noch da.`
        : `Beendet am ${dayText(subscription.endedAt)}. Bis ${lock} geht noch alles.`;
  }
}

/** The same for the apps: no word about buying or paying (see inApp.ts). */
export const appSentence = ({
  isLocked,
}: Pick<SubscriptionView, "isLocked">): string =>
  isLocked ? READS_ONLY : "Alles geht wie gewohnt.";
