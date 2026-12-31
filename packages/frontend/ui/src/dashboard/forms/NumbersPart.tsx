import { useState } from "react";
import { useGetQuestionnaireNumbersQuery } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import { NUMBER_PERIODS } from "@com.synergy/frontend-backend-dashboard/forms/statistics";
import { ChoiceBar } from "../builder/ChoiceBar";
import { QueryState } from "../offers/fields";
import { Card } from "../shared/page/Card";
import { EmptyState } from "../shared/page/EmptyState";
import { useT } from "../shared/language/useT";

const PERIODS = NUMBER_PERIODS.map((days) => ({
  key: String(days),
  name: days === 365 ? "1 Jahr" : `${days} Tage`,
}));

const Tile = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg border border-gray-200 bg-white p-3">
    <dt className="text-sm text-gray-600">{label}</dt>
    <dd className="text-2xl font-semibold text-gray-900">{value}</dd>
  </div>
);

/** How many opened, began and sent it, and where the others stopped. */
export const NumbersPart = ({ id }: { id: string }) => {
  const t = useT();
  const [days, setDays] = useState("30");
  const query = useGetQuestionnaireNumbersQuery(
    { id, days: Number(days) },
    { refetchOnMountOrArgChange: true }
  );
  const numbers = query.currentData?.data;
  const most = Math.max(
    1,
    ...(numbers?.stopped.map((page) => page.shown) ?? [])
  );
  return (
    <Card title={t("Zahlen")}>
      <ChoiceBar
        label={t("Zeitraum")}
        choices={PERIODS.map((entry) => ({ ...entry, name: t(entry.name) }))}
        value={days}
        onChange={setDays}
      />
      {!numbers ? (
        <QueryState
          query={query}
          failed={t("Die Zahlen konnten nicht geladen werden.")}
        />
      ) : !numbers.opened && !numbers.submitted ? (
        <EmptyState
          title={t("In dieser Zeit hat niemand den Fragebogen geöffnet.")}
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label={t("Geöffnet")} value={String(numbers.opened)} />
            <Tile label={t("Begonnen")} value={String(numbers.started)} />
            <Tile label={t("Abgeschickt")} value={String(numbers.submitted)} />
            <Tile
              label={t("Von denen, die begonnen haben")}
              value={numbers.share === null ? "–" : `${numbers.share} %`}
            />
          </dl>
          <h3 className="mb-1 mt-5 text-sm font-semibold text-gray-900">
            {t("Wo aufgehört wurde")}
          </h3>
          <ul className="divide-y divide-gray-200">
            {numbers.stopped.map(({ page, name, shown, stopped }) => (
              <li key={page} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="min-w-0 break-words font-medium text-gray-900">
                    {name}
                  </span>
                  <span className="text-gray-700">
                    {t(
                      stopped
                        ? `${stopped} von ${shown} haben hier aufgehört`
                        : shown
                          ? `${shown} gesehen, niemand hat aufgehört`
                          : "noch nicht gesehen"
                    )}
                  </span>
                </div>
                {/* Says nothing the words do not say. */}
                <div
                  aria-hidden="true"
                  className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-gray-100"
                >
                  <div
                    className="bg-synergy-light-blue"
                    style={{ width: `${((shown - stopped) / most) * 100}%` }}
                  />
                  <div
                    className="bg-amber-400"
                    style={{ width: `${(stopped / most) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 text-sm text-gray-600">
        {t(
          "Gezählt wird ohne Cookies und ohne zu wissen, wer es war. Neu geladene Seiten zählen noch einmal."
        )}
      </p>
    </Card>
  );
};

export default NumbersPart;
