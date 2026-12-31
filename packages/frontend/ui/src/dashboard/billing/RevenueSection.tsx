"use client";

import { Download } from "lucide-react";
import { useGetRevenueQuery } from "@com.synergy/frontend-backend-dashboard/api/billing";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { ActionButton, ProblemText, QueryState } from "../offers/fields";
import { useDownload } from "../shared/files/useDownload";
import { Card } from "../shared/page/Card";
import { MonthColumns } from "./MonthColumns";
import { TestModeNotice } from "./TestModeNotice";
import { dayText } from "./texts";
import { useT } from "../shared/language/useT";

const Figure = ({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
    <dt className="text-sm text-gray-600">{label}</dt>
    <dd className="mt-1 break-words text-xl font-semibold text-gray-900">
      {value}
    </dd>
  </div>
);

const Line = ({
  title,
  detail,
  value,
}: {
  title: string;
  detail: string;
  value: string;
}) => (
  <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 text-sm first:pt-0 last:pb-0">
    <span className="min-w-0 break-words">
      <span className="font-medium text-gray-900">{title}</span>
      <span className="block text-gray-600">{detail}</span>
    </span>
    <span className="font-medium text-gray-900">{value}</span>
  </li>
);

const Nothing = ({ children }: { children: string }) => (
  <p className="text-sm text-gray-600">{children}</p>
);

/** „Betreiber“ → „Umsatz“: what the subscriptions bring in. */
const RevenueSection = () => {
  const t = useT();
  const query = useGetRevenueQuery();
  const download = useDownload("Die Datei konnte nicht geladen werden.");
  const page = query.data?.data;
  if (!page) {
    return (
      <QueryState
        query={query}
        failed={t("Der Umsatz konnte nicht geladen werden.")}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <TestModeNotice mode={page.mode} />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Figure
          label={t("Im Monat, netto")}
          value={formatCents(page.monthlyCents)}
        />
        <Figure label={t("Laufende Abos")} value={page.running} />
        <Figure label={t("In der Probezeit")} value={page.trials} />
        <Figure label={t("Gekündigt")} value={page.leaving.length} />
        <Figure
          label={t("Offen, mit Steuer")}
          value={formatCents(page.openCents)}
        />
      </dl>

      <Card title={t("Bezahlt in den letzten 12 Monaten")}>
        <MonthColumns months={page.months} />
      </Card>

      <Card title={t("Offene Zahlungen")}>
        {page.open.length ? (
          <ul className="divide-y divide-gray-100">
            {page.open.map((entry, index) => (
              <Line
                key={`${entry.companyId}-${index}`}
                title={entry.companyName}
                detail={[
                  entry.text,
                  t(
                    entry.dueAt
                      ? `${entry.isLate ? "überfällig seit" : "zu zahlen bis"} ${dayText(entry.dueAt)}`
                      : ""
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                value={formatCents(entry.grossCents)}
              />
            ))}
          </ul>
        ) : (
          <Nothing>{t("Alles bezahlt.")}</Nothing>
        )}
      </Card>

      <Card title={t("Gekündigt, läuft noch")}>
        {page.leaving.length ? (
          <ul className="divide-y divide-gray-100">
            {page.leaving.map((entry) => (
              <Line
                key={entry.companyId}
                title={entry.companyName}
                detail={entry.reason || t("Ohne Grund")}
                value={t(entry.day && `bis ${dayText(entry.day)}`) || ""}
              />
            ))}
          </ul>
        ) : (
          <Nothing>{t("Niemand hat gekündigt.")}</Nothing>
        )}
      </Card>

      <Card title={t("Nach Paket")}>
        {page.plans.length ? (
          <ul className="divide-y divide-gray-100">
            {page.plans.map((plan) => (
              <Line
                key={plan.planName}
                title={plan.planName}
                detail={t(
                  plan.companies === 1 ? "1 Firma" : `${plan.companies} Firmen`
                )}
                value={t(`${formatCents(plan.monthlyCents)} im Monat`)}
              />
            ))}
          </ul>
        ) : (
          <Nothing>{t("Es läuft noch kein bezahltes Paket.")}</Nothing>
        )}
      </Card>

      <div>
        <ActionButton
          icon={Download}
          isBusy={download.isBusy}
          onClick={() =>
            download.open(
              "/api/dashboard/operator/revenue/export",
              `abo-rechnungen-${todayInVienna()}.csv`
            )
          }
        >
          {t("Alle Rechnungen für Excel")}
        </ActionButton>
        <ProblemText className="mt-2">{t(download.problem)}</ProblemText>
      </div>
    </div>
  );
};

export default RevenueSection;
