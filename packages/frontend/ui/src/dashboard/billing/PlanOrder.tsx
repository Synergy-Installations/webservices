"use client";

import { useEffect, useRef, useState } from "react";
import {
  useChangePlanMutation,
  useGetQuoteQuery,
  useOrderPlanMutation,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import type {
  Quote,
  SubscriptionPage,
} from "@com.synergy/frontend-backend-dashboard/billing/pages";
import {
  type BillingInterval,
  INTERVALS,
  type Plan,
  PLAN_LIMITS,
  priceOf,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  ROOMS,
  roomText,
} from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import { isInvoiceDataComplete } from "@com.synergy/frontend-backend-dashboard/billing/vat";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  ActionButton,
  CheckField,
  Choice,
  Hint,
  ProblemText,
  TextField,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { DetailList } from "../shared/page/DetailList";
import { LegalLinks } from "../companies/LegalLinks";
import { InvoiceDataForm } from "./InvoiceDataForm";
import { dayText } from "./texts";
import { inParts } from "../shared/language/inParts";
import { useT } from "../shared/language/useT";

const inDays = (days: number): string =>
  formatDay(todayInVienna(new Date(Date.now() + days * 24 * 60 * 60 * 1000)));

/** What is to pay, now and later. */
const Amounts = ({ quote }: { quote: Quote }) => {
  const t = useT();
  const per = INTERVALS[quote.interval].per;
  const { price, tax, discount, timing, trialDays } = quote;
  return (
    <DetailList
      rows={[
        {
          label: t("Paket"),
          value: `${formatCents(price.baseCents)} ${per}`,
        },
        ...(price.persons
          ? [
              {
                label:
                  price.persons === 1
                    ? "1 weitere Person"
                    : `${price.persons} weitere Personen`,
                value: `${formatCents(price.netCents - price.baseCents)} ${per}`,
              },
            ]
          : []),
        ...(discount
          ? [
              {
                label: t(`Gutschein ${discount.code}`),
                value: `−${formatCents(discount.cents)} (${discount.text})`,
              },
            ]
          : []),
        {
          label: t(
            tax.percent
              ? `Umsatzsteuer ${String(tax.percent).replace(".", ",")} %`
              : "Umsatzsteuer"
          ),
          value: tax.percent
            ? formatCents(quote.taxCents)
            : tax.note || "keine",
        },
        {
          label: t("Zusammen"),
          value: (
            <strong>
              {formatCents(quote.grossCents)} {t(per)}
            </strong>
          ),
        },
        {
          label: t(
            timing === "periodEnd"
              ? "Ab wann"
              : trialDays
                ? "Probezeit"
                : "Jetzt zu zahlen"
          ),
          value:
            timing === "periodEnd" ? (
              `Ab ${dayText(quote.at)}. Bis dahin bleibt alles, wie es ist.`
            ) : trialDays ? (
              `${trialDays} Tage kostenlos, die erste Zahlung kommt am ${inDays(trialDays)}. Bis dahin können Sie jederzeit kündigen.`
            ) : (
              <>
                <strong>{formatCents(quote.dueCents)}</strong>
                {timing === "now" &&
                  quote.dueCents > 0 &&
                  t(" für den Rest der Zeit, die schon bezahlt ist")}
              </>
            ),
        },
      ]}
    />
  );
};

/**
 * A chosen plan: how many persons, what it costs, and the button that
 * counts. For the first plan with invoice data, terms and way of paying.
 */
export const PlanOrder = ({
  page,
  plan,
  interval,
  onDone,
  onCancel,
}: {
  page: SubscriptionPage;
  plan: Plan;
  interval: BillingInterval;
  /** It counts already, without a page to pay on. */
  onDone: (text: string) => void;
  onCancel: () => void;
}) => {
  const t = useT();
  const { isOrder, subscription, terms, ways } = page;
  const usedPersons =
    page.usage.find(({ room }) => room === "users")?.used ?? 0;
  const mayAdd =
    plan.limits.users !== null &&
    priceOf(plan, { interval, persons: 1 }) !== null;
  const needed = mayAdd
    ? Math.max(0, usedPersons - (plan.limits.users ?? 0))
    : 0;
  const [persons, setPersons] = useState(
    String(plan.id === subscription.planId ? subscription.persons : needed)
  );
  const [typedCode, setTypedCode] = useState("");
  const [coupon, setCoupon] = useState("");
  const [way, setWay] = useState<"stripe" | "invoice">(
    ways.stripe ? "stripe" : "invoice"
  );
  const [accepted, setAccepted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  const count = Number(persons);
  const isCount = /^\d+$/.test(persons.trim()) && count <= PLAN_LIMITS.persons;
  const choice = { planId: plan.id, interval, persons: isCount ? count : 0 };
  const query = useGetQuoteQuery(
    { ...choice, coupon },
    { skip: !isCount, refetchOnMountOrArgChange: true }
  );
  // Never the amount of another choice.
  const quote = query.isFetching ? undefined : query.currentData?.data;
  const quoteProblem = query.isError ? problemOf(query.error) : null;
  const [order, ordering] = useOrderPlanMutation();
  const [change, changing] = useChangePlanMutation();
  const isBusy = ordering.isLoading || changing.isLoading || isLeaving;

  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    frame.current?.focus();
    frame.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  const needsData = isOrder && !page.isInvoiceDataSaved;
  const isFreePlan = quote?.price.netCents === 0;
  const canPay = isFreePlan || ways.stripe || ways.invoice;

  const submit = async () => {
    if (!quote) return;
    if (typedCode.trim() !== coupon) {
      setProblem(
        "Bitte den Gutschein zuerst einlösen oder das Feld leer lassen."
      );
      return;
    }
    if (isOrder && !accepted) {
      setProblem("Bitte bestätigen Sie zuerst die Bedingungen.");
      return;
    }
    setProblem(null);
    const result = isOrder
      ? await order({
          ...choice,
          coupon,
          way,
          accepted,
          termsVersion: terms.version,
        })
      : await change({ ...choice, at: quote.at });
    if ("error" in result) {
      setProblem(problemOf(result.error).message);
      return;
    }
    const url = result.data?.data.url;
    if (url) {
      setIsLeaving(true);
      window.location.assign(url);
      return;
    }
    onDone(
      t(
        quote.timing === "periodEnd"
          ? `Der Wechsel zu „${plan.name}“ ist für ${dayText(quote.at)} vorgemerkt.`
          : `„${plan.name}“ läuft.`
      )
    );
  };

  return (
    <div ref={frame} tabIndex={-1} className="scroll-mt-20 focus:outline-none">
      <Card
        title={t(isOrder ? `„${plan.name}“ bestellen` : `Zu „${plan.name}“`)}
        highlight
      >
        {needsData ? (
          <>
            <p className="mb-3 text-sm text-gray-600">
              {t("Wohin soll die Rechnung gehen?")}
            </p>
            <InvoiceDataForm
              stored={page.invoiceData}
              uidCheck={page.uidCheck}
              onSaved={() => setProblem(null)}
              onCancel={onCancel}
            />
          </>
        ) : (
          <div className="flex flex-col gap-4">
            {mayAdd && (
              <TextField
                label={t("Weitere Personen")}
                numeric
                className="max-w-xs"
                value={persons}
                error={t(
                  isCount ? undefined : "Bitte eine ganze Zahl eintragen."
                )}
                help={t(
                  `${plan.limits.users} sind schon dabei, bei Ihnen arbeiten gerade ${usedPersons}.`
                )}
                onChange={setPersons}
              />
            )}
            {isOrder && (
              <div className="flex flex-wrap items-end gap-2">
                <TextField
                  label={t("Gutschein")}
                  className="w-full max-w-xs"
                  maxLength={30}
                  value={typedCode}
                  error={quoteProblem?.fields.coupon}
                  onChange={(value) => {
                    setTypedCode(value);
                    if (!value.trim()) setCoupon("");
                  }}
                />
                {typedCode.trim() && typedCode.trim() !== coupon && (
                  <ActionButton onClick={() => setCoupon(typedCode.trim())}>
                    {t("Einlösen")}
                  </ActionButton>
                )}
              </div>
            )}

            {quote ? (
              <Amounts quote={quote} />
            ) : quoteProblem ? (
              !quoteProblem.fields.coupon && (
                <div>
                  <ProblemText>{t(quoteProblem.message)}</ProblemText>
                  <ActionButton
                    className="mt-3"
                    onClick={() => query.refetch()}
                  >
                    {t("Noch einmal versuchen")}
                  </ActionButton>
                </div>
              )
            ) : (
              isCount && (
                <p role="status" className="text-sm text-gray-600">
                  {t("Der Betrag wird berechnet…")}
                </p>
              )
            )}

            {!!quote?.tooMuch.length && (
              <Hint title={t("Das passt nicht ganz in dieses Paket")}>
                <ul className="ml-5 list-disc">
                  {quote.tooMuch.map(({ room, used, most }) => (
                    <li key={room}>
                      {t(
                        `${ROOMS[room]}: ${roomText(room, used)}, erlaubt sind ${roomText(room, most ?? 0)}`
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  {t(
                    "Es geht nichts verloren. Neues kommt aber erst wieder dazu, wenn Platz ist."
                  )}
                </p>
              </Hint>
            )}

            {isOrder && !isFreePlan && ways.stripe && ways.invoice && (
              <div>
                <p className="mb-2 text-sm text-gray-900">
                  {t("Wie möchten Sie bezahlen?")}
                </p>
                <Choice
                  label={t("Wie möchten Sie bezahlen?")}
                  options={{
                    stripe: t("Karte oder Bankeinzug"),
                    invoice: t("Auf Rechnung"),
                  }}
                  value={way}
                  onChange={setWay}
                />
              </div>
            )}
            {isOrder && !canPay && (
              <Hint>
                {t(
                  "Online bezahlen geht im Moment nicht. Bitte melden Sie sich bei uns, dann finden wir einen Weg."
                )}
              </Hint>
            )}
            {isOrder && canPay && (
              <CheckField
                checked={accepted}
                onChange={setAccepted}
                label={
                  <>
                    {inParts(
                      t(
                        `Ich bestelle für ${page.invoiceData.company} und bin mit <1></1> einverstanden.`
                      ),
                      () => (
                        <LegalLinks links={terms.links} />
                      )
                    )}
                  </>
                }
              />
            )}

            <ProblemText>{t(problem)}</ProblemText>
            <div className="flex flex-col gap-2 sm:flex-row">
              {(canPay || !isOrder) && (
                <ActionButton
                  variant="primary"
                  isBusy={isBusy}
                  disabled={!quote}
                  onClick={submit}
                >
                  {t(
                    quote?.timing === "periodEnd"
                      ? `Ab ${dayText(quote.at)} wechseln`
                      : isFreePlan
                        ? "Paket starten"
                        : isOrder
                          ? "Zahlungspflichtig bestellen"
                          : "Zahlungspflichtig wechseln"
                  )}
                </ActionButton>
              )}
              <ActionButton disabled={isBusy} onClick={onCancel}>
                {t("Abbrechen")}
              </ActionButton>
            </div>
            {isOrder && canPay && way === "stripe" && !isFreePlan && (
              <p className="text-sm text-gray-600">
                {t(
                  quote?.trialDays && !page.trialNeedsPayment
                    ? "Danach geht es zu Stripe. Eine Zahlungsart brauchen Sie erst nach der Probezeit."
                    : "Danach geht es zu Stripe, dort geben Sie Karte oder Konto ein."
                )}
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};

export default PlanOrder;
