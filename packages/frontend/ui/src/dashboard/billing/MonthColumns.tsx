"use client";

import { useState } from "react";
import type { MonthRevenue } from "@com.synergy/frontend-backend-dashboard/billing/revenue";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useT } from "../shared/language/useT";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";

/** "2026-12" → „Dez.“, with the year „Dezember 2026“. */
const monthName = (month: string, isLong = false): string =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString(
    "de-AT",
    isLong ? { month: "long", year: "numeric" } : { month: "short" }
  );

const detailOf = (
  { companies, started, ended }: MonthRevenue,
  t: Translate
): string =>
  [
    t(companies === 1 ? "von 1 Firma" : `von ${companies} Firmen`),
    started ? t(`${started} neu`) : "",
    ended ? t(`${ended} beendet`) : "",
  ]
    .filter(Boolean)
    .join(", ");

const HEIGHT = 140;

/** The last twelve months as columns, and the same as a table. */
export const MonthColumns = ({
  months,
}: {
  months: readonly MonthRevenue[];
}) => {
  const t = useT();
  const [pointed, setPointed] = useState<string | null>(null);
  const most = Math.max(1, ...months.map(({ netCents }) => netCents));
  const shown =
    months.find(({ month }) => month === pointed) ?? months[months.length - 1];
  if (!shown) return null;
  return (
    <div>
      <p className="text-sm text-gray-600">
        {t(monthName(shown.month, true))}{" "}
        <strong className="block text-xl font-semibold text-gray-900">
          {formatCents(shown.netCents)}
        </strong>
        {detailOf(shown, t)}
      </p>
      {/* The table below says the same. */}
      <div
        aria-hidden="true"
        className="mt-4 flex items-end border-b border-gray-300"
        onPointerLeave={() => setPointed(null)}
      >
        {months.map(({ month, netCents }) => (
          <div
            key={month}
            onPointerEnter={() => setPointed(month)}
            className="flex flex-1 items-end justify-center"
            style={{ height: HEIGHT }}
          >
            <div
              className={`w-full max-w-[24px] rounded-t ${
                month === shown.month ? "bg-cyan-800" : "bg-cyan-600"
              }`}
              style={{
                // Something small must not look like nothing.
                height: netCents
                  ? Math.max(3, Math.round((netCents / most) * HEIGHT))
                  : 0,
                marginInline: 2,
              }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex pt-1 text-xs text-gray-600">
        {months.map(({ month }, index) => (
          <span
            key={month}
            className={`flex-1 text-center ${index % 2 === months.length % 2 ? "invisible sm:visible" : ""}`}
          >
            {t(monthName(month))}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-gray-900">
          {t("Als Tabelle")}
        </summary>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-gray-900">
            <thead className="text-gray-600">
              <tr>
                {[
                  t("Monat"),
                  t("Bezahlt, netto"),
                  t("Firmen"),
                  t("Neu"),
                  t("Beendet"),
                ].map((name, index) => (
                  <th
                    key={name}
                    scope="col"
                    className={`whitespace-nowrap py-2 pr-4 font-normal last:pr-0 ${index ? "text-right" : ""}`}
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 tabular-nums">
              {[...months].reverse().map((entry) => (
                <tr key={entry.month}>
                  <th
                    scope="row"
                    className="whitespace-nowrap py-2 pr-4 font-normal"
                  >
                    {t(monthName(entry.month, true))}
                  </th>
                  <td className="whitespace-nowrap py-2 pr-4 text-right">
                    {formatCents(entry.netCents)}
                  </td>
                  <td className="py-2 pr-4 text-right">{entry.companies}</td>
                  <td className="py-2 pr-4 text-right">{entry.started}</td>
                  <td className="py-2 text-right">{entry.ended}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
};

export default MonthColumns;
