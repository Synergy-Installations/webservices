"use client";

import { useGetCalendarQuery } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CalendarDays } from "lucide-react";
import { Card } from "../../shared/page/Card";
import { focusRing } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

const DAYS = 14;
const inDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const SHOWN = 5;

/** The next Montagen this person may see. Nothing without any. */
export const AppointmentsTile = ({
  className = "",
}: {
  className?: string;
}) => {
  const t = useT();
  const today = todayInVienna();
  const { data } = useGetCalendarQuery({
    from: today,
    to: inDays(today, DAYS),
  });
  const next = (data?.data.bookings ?? [])
    .filter(({ status }) => status === "confirmed" || status === "reserved")
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (!next.length) return null;
  return (
    <Card
      title={t("Nächste Termine")}
      icon={CalendarDays}
      className={className}
    >
      <ul className="-mx-2">
        {next.slice(0, SHOWN).map((booking) => {
          const text = (
            <>
              <span className="min-w-0 break-words font-medium text-gray-900">
                {booking.customerName}
              </span>
              <span className="shrink-0 text-sm text-gray-700">
                {t(
                  booking.startDate <= today
                    ? `bis ${formatDay(booking.endDate)}`
                    : `ab ${formatDay(booking.startDate)}`
                )}
                {booking.status === "reserved" && t(" (reserviert)")}
              </span>
            </>
          );
          const classes =
            "flex min-h-[44px] items-center justify-between gap-3 rounded-lg px-2 py-1.5";
          return (
            <li key={String(booking._id)}>
              {booking.canOpenSubmit === false ? (
                <span className={classes}>{text}</span>
              ) : (
                <Link
                  href={`/dashboard/submits/${booking.inquiryId}/montagekalender`}
                  className={`${classes} hover:bg-gray-50 ${focusRing}`}
                >
                  {text}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {next.length > SHOWN && (
        <Link
          href="/dashboard/montagekalender"
          className={`mt-1 inline-block rounded text-sm font-medium text-cyan-700 underline ${focusRing}`}
        >
          {t(`Alle ${next.length} im Kalender`)}
        </Link>
      )}
    </Card>
  );
};

export default AppointmentsTile;
