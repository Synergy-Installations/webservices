"use client";

import { useGetMyStepsQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useGetTasksQuery } from "@com.synergy/frontend-backend-dashboard/api/tasks";
import { useGetWaitingQuery } from "@com.synergy/frontend-backend-dashboard/api/today";
import { useGetCalendarQuery } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import type { CalendarBooking } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import { DEFAULT_TASK_FILTERS } from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { CalendarDays, Coffee, MapPin } from "lucide-react";
import { UnreadTile } from "../builder/tiles/UnreadTile";
import { useUnread } from "../messages/useUnread";
import { QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { Card } from "../shared/page/Card";
import { focusRing, linkClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import { PageShell } from "../shared/page/PageShell";
import { MissingTile } from "../requests/MissingTile";
import { MyTasksCard } from "../steps/tasks/MyTasksCard";
import { QuietTile } from "./QuietTile";
import { WaitingTile } from "./WaitingTile";
import { useT } from "../shared/language/useT";

const nextDay = (day: string): string =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

const Appointment = ({ booking }: { booking: CalendarBooking }) => {
  const t = useT();
  return (
    <li className="py-2.5">
      <p className="break-words font-medium text-gray-900">
        {booking.canOpenSubmit === false ? (
          booking.customerName
        ) : (
          <Link
            href={`/dashboard/submits/${booking.inquiryId}`}
            className={`rounded underline decoration-gray-300 underline-offset-2 hover:decoration-gray-600 ${focusRing}`}
          >
            {booking.customerName || t("Montage")}
          </Link>
        )}
        {booking.status === "reserved" && (
          <span className="font-normal text-gray-600">
            {" "}
            {t("(reserviert)")}
          </span>
        )}
      </p>
      {booking.address && (
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.address)}`}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-start gap-1 py-1 text-sm ${linkClasses}`}
        >
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{booking.address}</span>
          <span className="sr-only">{t("(öffnet die Karte)")}</span>
        </a>
      )}
    </li>
  );
};

const Appointments = () => {
  const t = useT();
  const today = todayInVienna();
  const tomorrow = nextDay(today);
  const query = useGetCalendarQuery({ from: today, to: tomorrow });
  const bookings = query.data?.data.bookings;
  return (
    <Card
      title={t("Termine")}
      icon={CalendarDays}
      action={
        <Link
          href="/dashboard/montagekalender"
          className={`inline-block py-3 text-sm ${linkClasses}`}
        >
          {t("Kalender")}
        </Link>
      }
    >
      {bookings ? (
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {[
            { label: t("Heute"), day: today },
            { label: t("Morgen"), day: tomorrow },
          ].map(({ label, day }) => {
            const there = bookings.filter(
              ({ startDate, endDate }) => startDate <= day && endDate >= day
            );
            return (
              <section key={day}>
                <h3 className="text-sm font-semibold text-gray-700">
                  {t(label)}
                  <span className="font-normal text-gray-600">
                    , {formatDay(day)}
                  </span>
                </h3>
                {there.length ? (
                  <ul className="divide-y divide-gray-100">
                    {there.map((booking) => (
                      <Appointment
                        key={String(booking._id)}
                        booking={booking}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="py-2.5 text-sm text-gray-600">
                    {t("Nichts geplant.")}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <QueryState
          query={query}
          failed={t("Die Termine konnten nicht geladen werden.")}
        />
      )}
    </Card>
  );
};

/** Without the calendar the page could be empty: then it says so. */
const NothingOpen = () => {
  const t = useT();
  const { canViewMontageCalendar } = useAccess();
  const { isOn } = useFeatures();
  const unread = useUnread();
  const waiting = useGetWaitingQuery();
  const steps = useGetMyStepsQuery(undefined, { skip: !isOn("stepTasks") });
  const tasks = useGetTasksQuery(DEFAULT_TASK_FILTERS, {
    skip: !isOn("allTasks"),
  });
  const tomorrow = nextDay(todayInVienna());
  if (
    canViewMontageCalendar ||
    unread.total > 0 ||
    steps.isLoading ||
    tasks.isLoading ||
    [...(steps.data?.data.steps ?? []), ...(tasks.data?.data.rows ?? [])].some(
      ({ dueDate }) => dueDate && dueDate <= tomorrow
    )
  ) {
    return null;
  }
  if (!waiting.data) {
    return (
      <Card title={t("Heute")} className="lg:col-span-2">
        <QueryState
          query={waiting}
          failed={t("Was heute ansteht, konnte nicht geladen werden.")}
        />
      </Card>
    );
  }
  return waiting.data.data.waiting.length ? null : (
    <div className="rounded-xl border border-gray-200 bg-white lg:col-span-2">
      <EmptyState icon={Coffee} title={t("Für heute ist nichts offen")} />
    </div>
  );
};

/** „Heute“: what somebody looks at in the morning. */
export const TodayPage = () => {
  const t = useT();
  const { canViewMontageCalendar, canSearchUsers } = useAccess();
  return (
    <PageShell title={t("Heute")}>
      <FeatureGate
        feature="todayPage"
        allowed={canViewMontageCalendar || canSearchUsers}
      >
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <NothingOpen />
          <div className="contents lg:block lg:space-y-4">
            {canViewMontageCalendar && <Appointments />}
            <MyTasksCard isDueOnly />
          </div>
          <div className="contents lg:block lg:space-y-4">
            <WaitingTile />
            <MissingTile />
            <UnreadTile />
            <QuietTile />
          </div>
        </div>
      </FeatureGate>
    </PageShell>
  );
};

export default TodayPage;
