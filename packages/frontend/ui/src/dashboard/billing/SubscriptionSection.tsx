"use client";

import { useEffect, useState } from "react";
import { useGetSubscriptionQuery } from "@com.synergy/frontend-backend-dashboard/api/billing";
import type { SubscriptionPage } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import {
  type BillingInterval,
  INTERVALS,
  type Plan,
  priceOf,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { ActionButton, Choice, QueryState } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { DetailList } from "../shared/page/DetailList";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { CurrentPlan } from "./CurrentPlan";
import { useIsApp } from "./inApp";
import { InvoiceDataForm } from "./InvoiceDataForm";
import { PaymentList } from "./PaymentList";
import { PlanList } from "./PlanList";
import { PlanOrder } from "./PlanOrder";
import { TestModeNotice } from "./TestModeNotice";
import { UsageList } from "./UsageList";
import { appSentence, stateTone } from "./texts";

const FAILED = "Ihr Abo konnte nicht geladen werden.";

/** The bank takes a moment: how often and how long to ask again. */
const TRIES = 10;
const PAUSE_MS = 3_000;

/** Back from paying („?bezahlt=1“): asks until the plan runs. */
function useReturn(isOrder: boolean | undefined, refetch: () => unknown) {
  const [isBack] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("bezahlt")
  );
  const [tries, setTries] = useState(0);
  const isWaiting = isBack && isOrder === true && tries < TRIES;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => {
      refetch();
      setTries((before) => before + 1);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [isWaiting, tries, refetch]);
  // Said once is enough, also if somebody loads the page again.
  useEffect(() => {
    if (isBack && isOrder === false) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [isBack, isOrder]);
  if (!isBack || isOrder === undefined) return null;
  if (!isOrder) return "Danke! Ihr Paket läuft.";
  return isWaiting
    ? "Ihre Bestellung wird geprüft. Das dauert nur einen Moment…"
    : "Ihre Bestellung ist noch nicht da. Sobald sie bestätigt ist, läuft Ihr Paket von selbst.";
}

const Usage = ({ page }: { page: SubscriptionPage }) => (
  <Card title="Verbrauch">
    <UsageList usage={page.usage} warnPercent={page.warnPercent} />
    {page.usage.some(({ room }) => room === "users") && (
      <p className="mt-3 text-sm text-gray-600">
        Kunden und Gäste in Projekten zählen nicht als Personen.
      </p>
    )}
  </Card>
);

const PlanChoice = ({
  page,
  onDone,
}: {
  page: SubscriptionPage;
  onDone: (text: string) => void;
}) => {
  const { plans, plan: current, subscription, isOrder } = page;
  // Whoever has a plan that is not offered any more may keep changing it.
  const offered =
    current && !isOrder && !plans.some(({ id }) => id === current.id)
      ? [current, ...plans]
      : plans;
  const has = (interval: BillingInterval) =>
    offered.some((plan) => priceOf(plan, { interval, persons: 0 }));
  const [interval, setInterval] = useState<BillingInterval>(() =>
    isOrder ? (has("month") ? "month" : "year") : subscription.interval
  );
  const [chosen, setChosen] = useState<Plan | null>(null);

  if (!offered.length) {
    return (
      <Card title="Pakete">
        <EmptyState title="Im Moment gibt es keine Pakete zur Auswahl.">
          Bitte melden Sie sich bei uns.
        </EmptyState>
      </Card>
    );
  }
  return (
    <>
      <Card title={isOrder ? "Paket wählen" : "Paket wechseln"}>
        {has("month") && has("year") && (
          <div className="mb-4">
            <Choice
              label="Wie oft bezahlen?"
              options={{
                month: INTERVALS.month.name,
                year: INTERVALS.year.name,
              }}
              value={interval}
              onChange={setInterval}
            />
          </div>
        )}
        <PlanList
          plans={offered}
          interval={interval}
          currentId={isOrder ? null : subscription.planId}
          chosenId={chosen?.id ?? null}
          onChoose={setChosen}
        />
      </Card>
      {chosen && (
        <PlanOrder
          key={`${chosen.id}-${interval}`}
          page={page}
          plan={chosen}
          interval={interval}
          onDone={(text) => {
            setChosen(null);
            onDone(text);
          }}
          onCancel={() => setChosen(null)}
        />
      )}
    </>
  );
};

const InvoiceData = ({ page }: { page: SubscriptionPage }) => {
  const [isEditing, setIsEditing] = useState(false);
  const { invoiceData: data, uidCheck, tax } = page;
  return (
    <Card
      title="Daten für die Rechnung"
      action={
        !isEditing && (
          <ActionButton variant="quiet" onClick={() => setIsEditing(true)}>
            Ändern
          </ActionButton>
        )
      }
    >
      {isEditing ? (
        <InvoiceDataForm
          stored={data}
          uidCheck={uidCheck}
          onSaved={() => setIsEditing(false)}
          onCancel={() => setIsEditing(false)}
        />
      ) : (
        <DetailList
          rows={[
            {
              label: "Adresse",
              value: `${data.company}\n${data.street}\n${data.postalCode} ${data.city}`,
            },
            { label: "E-Mail", value: data.email },
            ...(data.uid ? [{ label: "UID-Nummer", value: data.uid }] : []),
            {
              label: "Umsatzsteuer",
              value: tax.percent
                ? `${String(tax.percent).replace(".", ",")} %`
                : tax.note,
            },
          ]}
        />
      )}
    </Card>
  );
};

/** In the apps: which plan and how much of it is used, nothing else. */
const InApp = ({ page }: { page: SubscriptionPage }) => (
  <div className="flex flex-col gap-4">
    <Card
      title={page.subscription.planName || "Ihr Bereich"}
      action={
        page.subscription.isLocked && (
          <StatusBadge tone={stateTone(page.subscription)}>
            Nur lesen
          </StatusBadge>
        )
      }
      highlight
    >
      <p className="text-gray-900">{appSentence(page.subscription)}</p>
    </Card>
    <Usage page={page} />
  </div>
);

/** „Einstellungen“ → „Abo“: everything a company does with its plan. */
const SubscriptionSection = () => {
  const query = useGetSubscriptionQuery();
  const isApp = useIsApp();
  const page = query.data?.data;
  const returned = useReturn(page?.isOrder, query.refetch);
  const [done, setDone] = useState<string | null>(null);
  if (!page) return <QueryState query={query} failed={FAILED} />;
  if (isApp) return <InApp page={page} />;
  return (
    <div className="flex flex-col gap-4">
      <TestModeNotice mode={page.mode} />
      {/* Always there, so that a screen reader hears the change. */}
      <p role="status" className="font-medium text-green-800 empty:hidden">
        {done ?? returned}
      </p>
      <CurrentPlan page={page} />
      <Usage page={page} />
      <PlanChoice page={page} onDone={setDone} />
      {page.isInvoiceDataSaved && <InvoiceData page={page} />}
      {page.payments.length > 0 && (
        <Card title="Rechnungen">
          <PaymentList payments={page.payments} />
        </Card>
      )}
    </div>
  );
};

export default SubscriptionSection;
