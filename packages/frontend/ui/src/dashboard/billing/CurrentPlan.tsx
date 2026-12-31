"use client";

import { useState } from "react";
import {
  useCancelSubscriptionMutation,
  useDropPlannedChangeMutation,
  useOpenPortalMutation,
  useUndoCancelMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import type { SubscriptionPage } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import {
  priceFrom,
  priceText,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { isRunning } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  Hint,
  ProblemText,
  Question,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { buttonClasses } from "../shared/page/classes";
import { Card } from "../shared/page/Card";
import { DetailList } from "../shared/page/DetailList";
import { StatusBadge } from "../shared/page/StatusBadge";
import { dayText, stateName, statusSentence, stateTone } from "./texts";
import { useT } from "../shared/language/useT";

/** „Karte •••• 4242“, or how the invoices come. */
const payingText = ({ subscription }: SubscriptionPage): string =>
  subscription.payment === "invoice"
    ? subscription.netCents
      ? "Auf Rechnung"
      : ""
    : subscription.paidWith;

const PlannedHint = ({ page }: { page: SubscriptionPage }) => {
  const t = useT();
  const [drop, { isLoading, error }] = useDropPlannedChangeMutation();
  const { planned, planId, cancelAtPeriodEnd } = page.subscription;
  if (!planned || cancelAtPeriodEnd) return null;
  const { netCents } = priceFrom(
    planned.baseCents,
    planned.personCents,
    planned.persons
  );
  const name =
    [...page.plans, page.plan].find((plan) => plan?.id === planned.planId)
      ?.name ?? t("ein anderes Paket");
  const price = t(`${priceText(netCents, planned.interval)} ohne Umsatzsteuer`);
  return (
    <Hint>
      {planned.reason === "price" ? (
        <p>{t(`Neuer Preis ab ${dayText(planned.at)}: ${price}.`)}</p>
      ) : (
        <>
          <p>
            {t(
              `Ab ${dayText(planned.at)}: ${planned.planId === planId ? "weiter mit" : "Wechsel zu"} „${name}“${planned.persons > 0 ? ` mit ${planned.persons} weiteren ${planned.persons === 1 ? "Person" : "Personen"}` : ""}, ${price}.`
            )}
          </p>
          <ActionButton
            className="mt-3"
            isBusy={isLoading}
            onClick={() => drop()}
          >
            {t("Doch nicht wechseln")}
          </ActionButton>
          <ProblemText className="mt-2">
            {t(error && problemOf(error).message)}
          </ProblemText>
        </>
      )}
    </Hint>
  );
};

/** What runs now, what is open, and how to stop. */
export const CurrentPlan = ({ page }: { page: SubscriptionPage }) => {
  const t = useT();
  const { subscription } = page;
  const [isAsking, setIsAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [cancel, cancelling] = useCancelSubscriptionMutation();
  const [undo, undoing] = useUndoCancelMutation();
  const [openPortal, opening] = useOpenPortalMutation();
  const [isLeaving, setIsLeaving] = useState(false);
  const { state, openInvoice, cancelAtPeriodEnd, discount } = subscription;
  const runs = isRunning(state);
  const endsOn = dayText(
    state === "trial" ? subscription.trialEndsAt : subscription.periodEnd
  );

  const toPortal = async () => {
    const result = await openPortal();
    if (!("data" in result) || !result.data) return;
    setIsLeaving(true);
    window.location.assign(result.data.data.url);
  };

  return (
    <Card
      title={runs || state === "ended" ? subscription.planName : t("Ihr Paket")}
      action={
        <StatusBadge tone={stateTone(subscription)}>
          {t(stateName(subscription))}
        </StatusBadge>
      }
      highlight
    >
      <div className="flex flex-col gap-4">
        <p className="text-gray-900">
          {t(statusSentence(subscription, page.lentPlanName))}
        </p>
        {openInvoice && (
          <Hint title={t(`Offen: ${formatCents(openInvoice.grossCents)}`)}>
            {openInvoice.url ? (
              <a
                href={openInvoice.url}
                className={buttonClasses("primary", "mt-2")}
              >
                {t("Jetzt bezahlen")}
              </a>
            ) : (
              <p>
                {t(
                  "Bitte überweisen Sie den Betrag wie auf der Rechnung angegeben."
                )}
              </p>
            )}
          </Hint>
        )}
        <PlannedHint page={page} />
        {runs && (
          <DetailList
            rows={[
              {
                label: t("Preis"),
                value: t(
                  subscription.netCents
                    ? `${priceText(subscription.netCents, subscription.interval)} ohne Umsatzsteuer`
                    : "Kostenlos"
                ),
              },
              ...(subscription.persons
                ? [
                    {
                      label: t("Weitere Personen"),
                      value: String(subscription.persons),
                    },
                  ]
                : []),
              ...(discount
                ? [
                    {
                      label: t(`Gutschein ${discount.code}`),
                      value: t(discount.text),
                    },
                  ]
                : []),
              ...(payingText(page)
                ? [{ label: t("Bezahlt mit"), value: t(payingText(page)) }]
                : []),
            ]}
          />
        )}

        {isAsking ? (
          <Question
            confirm={t(`Zum ${endsOn} kündigen`)}
            variant="danger"
            isBusy={cancelling.isLoading}
            onConfirm={async () => {
              const result = await cancel({ reason });
              if (!("error" in result)) setIsAsking(false);
            }}
            onCancel={() => setIsAsking(false)}
          >
            <p className="mb-3">
              {t(
                `Bis ${endsOn} geht alles wie gewohnt. Danach können Sie noch lesen und Ihre Daten herunterladen. Bis dahin können Sie die Kündigung zurücknehmen.`
              )}
            </p>
            <TextField
              label={t("Warum hören Sie auf? (freiwillig)")}
              rows={2}
              maxLength={500}
              value={reason}
              onChange={setReason}
            />
            <ProblemText className="mt-2">
              {t(cancelling.error && problemOf(cancelling.error).message)}
            </ProblemText>
          </Question>
        ) : (
          <div className="flex flex-col gap-2 empty:hidden sm:flex-row sm:flex-wrap">
            {page.hasPortal && (
              <ActionButton
                isBusy={opening.isLoading || isLeaving}
                onClick={toPortal}
              >
                {t("Zahlungsart und Rechnungen")}
              </ActionButton>
            )}
            {runs &&
              (cancelAtPeriodEnd ? (
                <ActionButton
                  variant="primary"
                  isBusy={undoing.isLoading}
                  onClick={() => undo()}
                >
                  {t("Kündigung zurücknehmen")}
                </ActionButton>
              ) : (
                <ActionButton
                  variant="quiet"
                  onClick={() => {
                    cancelling.reset();
                    setIsAsking(true);
                  }}
                >
                  {t("Kündigen")}
                </ActionButton>
              ))}
          </div>
        )}
        <ProblemText>
          {t(
            (opening.error && problemOf(opening.error).message) ||
              (undoing.error && problemOf(undoing.error).message)
          )}
        </ProblemText>
      </div>
    </Card>
  );
};

export default CurrentPlan;
