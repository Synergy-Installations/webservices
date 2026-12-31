"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  type CalendarEntry,
  useGetJobsCalendarQuery,
} from "@com.synergy/frontend-backend-dashboard/api/guestCompanies";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  nextDay,
  WEEKDAYS,
  weekdayOf,
} from "@com.synergy/frontend-backend-dashboard/portal/availability";
import { periodText } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ActionButton, QueryState } from "../../offers/fields";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

const WEEKS = 4;
const mondayOf = (day: string) => nextDay(day, -weekdayOf(day));

const Week = ({
  from,
  entries,
}: {
  from: string;
  entries: CalendarEntry[];
}) => {
  const t = useT();
  const to = nextDay(from, 6);
  const here = entries.filter((entry) => entry.from <= to && entry.to >= from);
  return (
    <section
      aria-label={t(`Woche ab ${formatDay(from)}`)}
      className="border-t border-gray-200 py-2 first:border-t-0"
    >
      <div className="grid grid-cols-7 text-xs text-gray-600" aria-hidden>
        {WEEKDAYS.map((name, index) => (
          <span key={name}>
            {t(name)} {Number(nextDay(from, index).slice(8))}.
          </span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-y-1">
        {here.map((entry) => {
          const start = entry.from < from ? 0 : weekdayOf(entry.from);
          const end = entry.to > to ? 6 : weekdayOf(entry.to);
          const text = entry.owner
            ? `${entry.title} (${entry.owner})`
            : entry.title;
          return (
            <Link
              key={entry.id}
              href={`/dashboard/submits/${entry.submitId}`}
              title={`${text}, ${t(periodText(entry))}`}
              style={{ gridColumn: `${start + 1} / ${end + 2}` }}
              className={`flex min-h-[44px] min-w-0 items-center rounded px-2 text-sm sm:min-h-[32px] ${focusRing} ${
                entry.owner
                  ? "bg-amber-100 text-amber-950"
                  : "bg-cyan-100 text-cyan-950"
              }`}
            >
              <span className="truncate">{text}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
};

/** Own appointments and jobs at others in one calendar, four weeks. */
export const JobsCalendar = () => {
  const t = useT();
  const [from, setFrom] = useState(() => mondayOf(todayInVienna()));
  const query = useGetJobsCalendarQuery(from);
  const entries = query.data?.data.entries ?? [];
  return (
    <Card title={t("Kalender")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <ActionButton
          variant="quiet"
          icon={ChevronLeft}
          onClick={() => setFrom(nextDay(from, -7 * WEEKS))}
        >
          <span className="sr-only">{t("Vier Wochen")} </span>
          {t("Zurück")}
        </ActionButton>
        <p className="text-sm text-gray-900">
          {t(
            `${formatDay(from)} bis ${formatDay(nextDay(from, 7 * WEEKS - 1))}`
          )}
        </p>
        <ActionButton
          variant="quiet"
          icon={ChevronRight}
          onClick={() => setFrom(nextDay(from, 7 * WEEKS))}
        >
          {t("Weiter")}
        </ActionButton>
      </div>
      {!query.data ? (
        <QueryState
          query={query}
          failed={t("Der Kalender konnte nicht geladen werden.")}
        />
      ) : (
        <>
          {Array.from({ length: WEEKS }, (_, week) => (
            <Week key={week} from={nextDay(from, week * 7)} entries={entries} />
          ))}
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-cyan-200" aria-hidden />
              {t("Eigene Projekte")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-amber-200" aria-hidden />
              {t("Bei anderen Firmen")}
            </span>
          </p>
        </>
      )}
    </Card>
  );
};
