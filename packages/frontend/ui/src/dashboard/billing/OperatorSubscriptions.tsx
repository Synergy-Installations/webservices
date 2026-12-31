"use client";

import { useState } from "react";
import {
  useCheckSubscriptionsMutation,
  useGetSubscriptionsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/billing";
import type { SubscriptionsOverview } from "@com.synergy/frontend-backend-dashboard/billing/pages";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import {
  ActionButton,
  Choice,
  Hint,
  ProblemText,
  QueryState,
} from "../offers/fields";
import { problemOf } from "../offers/problem";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { DetailList } from "../shared/page/DetailList";
import { OperatorCompanies } from "./OperatorCompanies";
import { OperatorCoupons } from "./OperatorCoupons";
import { OperatorPlans } from "./OperatorPlans";
import { TestModeNotice } from "./TestModeNotice";
import { useT } from "../shared/language/useT";

const TABS = {
  companies: "Firmen",
  plans: "Pakete",
  coupons: "Gutscheine",
} as const;

const RULES_PAGE = "/dashboard/einstellungen/funktionen";

/** „31.12.2026, 05:00“ */
const timeText = (iso: string | null): string =>
  iso
    ? `${formatDay(todayInVienna(new Date(iso)))}, ${new Date(
        iso
      ).toLocaleTimeString("de-AT", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Vienna",
      })}`
    : "Noch nie";

/** What still has to be set up. */
const missingIn = (overview: SubscriptionsOverview): string[] =>
  [
    overview.problem,
    overview.mode && !overview.isWebhookReady
      ? "Stripe kann sich noch nicht bei uns melden (STRIPE_WEBHOOK_SECRET fehlt). Bis dahin merken wir Zahlungen erst, wenn jemand die Seite „Abo“ öffnet, oder beim täglichen Lauf."
      : null,
    overview.missingTerms,
  ].filter((text): text is string => !!text);

/** Setting it up, and what otherwise runs by itself. */
const Connection = ({
  overview,
  missing,
}: {
  overview: SubscriptionsOverview;
  missing: readonly string[];
}) => {
  const t = useT();
  const [check, { data, error, isLoading, originalArgs }] =
    useCheckSubscriptionsMutation();
  const events = data?.data.events;
  const run = data?.data.run;

  return (
    <Card title={t("Verbindung und Regeln")}>
      {missing.length > 0 && (
        <div className="mb-4">
          <Hint title={t("Noch zu tun")}>
            <ul className="ml-5 list-disc">
              {missing.map((text) => (
                <li key={text}>{t(text)}</li>
              ))}
            </ul>
          </Hint>
        </div>
      )}
      <DetailList
        rows={[
          {
            label: t("Letzte Meldung von Stripe"),
            value: t(timeText(overview.lastEventAt)),
          },
          {
            label: t("Letzter täglicher Lauf"),
            value: t(timeText(overview.lastRunAt)),
          },
        ]}
      />
      <p className="mt-3 text-sm text-gray-600">
        {t("Fristen, E-Mails, Umsatzsteuer und Bedingungen stehen unter")}{" "}
        <Link href={RULES_PAGE} className={linkClasses}>
          {t("Einstellungen → Funktionen → Abos")}
        </Link>
        .
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <ActionButton
          isBusy={isLoading && originalArgs?.what === "all"}
          disabled={isLoading}
          onClick={() => check({ what: "all" })}
        >
          {t("Jetzt alles abgleichen")}
        </ActionButton>
        {overview.mode && (
          <ActionButton
            variant="quiet"
            isBusy={isLoading && originalArgs?.what === "events"}
            disabled={isLoading}
            onClick={() => check({ what: "events" })}
          >
            {t("Meldungen der letzten 2 Tage holen")}
          </ActionButton>
        )}
      </div>
      <p role="status" className="mt-2 text-sm text-gray-900 empty:hidden">
        {run &&
          t(
            `Abgeglichen: ${run.settled}. Fehlgeschlagen: ${run.failed}.${run.left ? ` Noch offen: ${run.left}, bitte noch einmal.` : ""}`
          )}
        {events &&
          t(
            `Neu verarbeitet: ${events.done}. Schon bekannt: ${events.known}. Ohne Bezug zu einer Firma: ${events.foreign}. Fehlgeschlagen: ${events.failed}.`
          )}
      </p>
      <ProblemText className="mt-2">
        {t(error && problemOf(error).message)}
      </ProblemText>
    </Card>
  );
};

/** „Betreiber“ → „Abos“: plans, vouchers and the companies on them. */
const OperatorSubscriptions = () => {
  const t = useT();
  const query = useGetSubscriptionsQuery();
  const [tab, setTab] = useState<keyof typeof TABS>("companies");
  const overview = query.data?.data;
  if (!overview) {
    return (
      <QueryState
        query={query}
        failed={t("Die Abos konnten nicht geladen werden.")}
      />
    );
  }
  const missing = missingIn(overview);
  const connection = <Connection overview={overview} missing={missing} />;
  return (
    <div className="flex flex-col gap-4">
      <TestModeNotice mode={overview.mode} />
      {missing.length > 0 && connection}
      <Choice
        label={t("Ansicht")}
        options={t.all(TABS)}
        value={tab}
        onChange={setTab}
      />
      {tab === "companies" && <OperatorCompanies rows={overview.rows} />}
      {tab === "plans" && <OperatorPlans />}
      {tab === "coupons" && <OperatorCoupons />}
      {!missing.length && connection}
    </div>
  );
};

export default OperatorSubscriptions;
