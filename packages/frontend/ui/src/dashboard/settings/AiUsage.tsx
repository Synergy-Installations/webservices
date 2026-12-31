"use client";

import { useGetAiUsageQuery } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { formatDollars } from "@com.synergy/frontend-backend-dashboard/ai/prices";
import type { AiUsageMonth } from "@com.synergy/frontend-backend-dashboard/ai/usage";
import { Card } from "../shared/page/Card";
import { SettingsLoading } from "./SettingsLoading";

/** "2027-01" → „Jänner 2027“ */
const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("de-AT", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Vienna",
  });

const count = (value: number) => value.toLocaleString("de-DE");

/** Null while nothing was counted, as in months from before. */
const aboutDollars = (cost: number | null) =>
  cost === null ? null : `ungefähr ${formatDollars(cost)}`;

/** „Claude“: how often each function asked Claude, against the limit. */
export const AiUsage = () => {
  const query = useGetAiUsageQuery();
  const data = query.data?.data;
  if (!data) return <SettingsLoading query={query} />;
  const [current] = data.months;
  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-gray-600">
        {data.limit === null
          ? `Diesen Monat: ${count(current.calls)} Aufrufe. Es gibt keine Obergrenze.`
          : `Diesen Monat: ${count(data.limitCalls)} von höchstens ${count(data.limit)} Aufrufen. Der Assistent auf der Website und der für Kunden, Montageteams und Subfirmen zählen hier nicht mit, sie haben eigene Grenzen.`}{" "}
        Die Obergrenze ändern Sie bei „Funktionen“ unter „Allgemein“. Die
        Beträge sind mit den Listenpreisen gerechnet und ungefähr. Genau steht
        es im Anthropic-Konto.
      </p>
      <div className="flex flex-col gap-4">
        {data.months.map((month) => (
          <MonthCard key={month.month} {...month} />
        ))}
      </div>
      <p className="mt-3 max-w-prose text-sm text-gray-600">
        Gezählt wird nur, wie oft und wie viel Text, nie der Inhalt. Dateien,
        die Claude im Fragebogen der Website liest, sind nicht dabei.
      </p>
    </>
  );
};

const MonthCard = ({ month, cost, rows }: AiUsageMonth) => (
  <Card title={monthName(month)}>
    {cost !== null && (
      <p className="mb-1 text-sm text-gray-600">
        Zusammen {aboutDollars(cost)}
      </p>
    )}
    {rows.length === 0 ? (
      <p className="text-sm text-gray-600">Claude wurde nicht gefragt.</p>
    ) : (
      <ul className="divide-y divide-gray-100 text-sm">
        {rows.map((row) => (
          <li
            key={row.feature}
            className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
          >
            <span className="font-medium text-gray-900">{row.name}</span>
            <span className="text-gray-600">
              {count(row.calls)} {row.calls === 1 ? "Aufruf" : "Aufrufe"}
              {row.failed > 0 && `, davon ${count(row.failed)} ohne Ergebnis`}
              {" · "}
              {[`${count(row.tokens)} Tokens`, aboutDollars(row.cost)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    )}
  </Card>
);

export default AiUsage;
