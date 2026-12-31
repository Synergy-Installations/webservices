"use client";

import { useMemo } from "react";
import { CalendarDays } from "lucide-react";
import type { CalendarBooking } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import { formatDateKey } from "../../shared/montage/MontageSlotCalendar";
import { buttonClasses } from "../shared/page/classes";
import { EmptyState } from "../shared/page/EmptyState";
import {
  groupAppointments,
  powerLabel,
  responseOf,
  workingDaysLabel,
} from "./bookingTexts";
import { BookingBadges, ContactLinks } from "./JobCard";
import { TeamAnswer } from "./TeamAnswer";
import { useT } from "../shared/language/useT";

/**
 * „Heute, diese Woche, später“: the next appointments with what a Monteur
 * needs on the way. The server only sends the own team's.
 */
export const AppointmentList = ({
  bookings,
  equipment,
  teamId,
  today,
  isOffice,
  onOpen,
}: {
  bookings: CalendarBooking[];
  /** Geräte of these bookings. */
  equipment: { _id: unknown; name: string }[];
  /** The office may look at one team; undefined: all. */
  teamId?: string;
  today: string;
  isOffice: boolean;
  onOpen: (booking: CalendarBooking, teamId: string) => void;
}) => {
  const t = useT();
  const groups = useMemo(
    () =>
      groupAppointments(
        teamId
          ? bookings.filter((booking) =>
              booking.teamIds.map(String).includes(teamId)
            )
          : bookings,
        today
      ),
    [bookings, teamId, today]
  );
  if (!groups.today.length && !groups.week.length && !groups.later.length) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white">
        <EmptyState icon={CalendarDays} title={t("Keine kommenden Termine")} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {(
        [
          [t("Heute"), groups.today],
          [t("Diese Woche"), groups.week],
          [t("Später"), groups.later],
        ] as const
      ).map(([title, list]) => (
        <section key={title} aria-label={title}>
          <h2 className="mb-2 text-lg font-semibold text-gray-900">{title}</h2>
          {list.length === 0 ? (
            <p className="text-sm text-gray-600">{t("Keine Termine.")}</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {list.map((booking) => {
                const own = teamId ?? String(booking.teamIds[0]);
                const part = (booking.assignments ?? []).find(
                  (entry) => String(entry.teamId) === own
                );
                const scope =
                  !isOffice && part?.labels.length
                    ? part.labels
                    : booking.components;
                const tools = equipment.filter((entry) =>
                  (booking.equipmentIds ?? [])
                    .map(String)
                    .includes(String(entry._id))
                );
                return (
                  <li
                    key={String(booking._id)}
                    className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
                  >
                    <div>
                      <p className="font-semibold text-gray-900">
                        {formatDateKey(booking.startDate)}
                        {booking.endDate !== booking.startDate &&
                          ` – ${formatDateKey(booking.endDate)}`}
                      </p>
                      <p className="text-gray-900">
                        {booking.customerName || t("Kunde")}
                      </p>
                    </div>
                    <BookingBadges
                      booking={booking}
                      teamId={own}
                      isOffice={isOffice}
                    />
                    <p className="text-sm text-gray-700">
                      {[
                        t(workingDaysLabel(booking.workingDays.length)),
                        t(powerLabel(booking.kWp)),
                        ...(scope ?? []),
                      ].join(" · ")}
                    </p>
                    {tools.length > 0 && (
                      <p className="text-sm text-gray-700">
                        {t(
                          `Geräte: ${tools.map((entry) => entry.name).join(", ")}`
                        )}
                      </p>
                    )}
                    <div>
                      <ContactLinks booking={booking} />
                    </div>
                    {!isOffice &&
                      responseOf(booking.teamResponses, own)?.status ===
                        "pending" && (
                        <TeamAnswer bookingId={String(booking._id)} />
                      )}
                    <button
                      type="button"
                      onClick={() => onOpen(booking, own)}
                      className={buttonClasses(
                        "secondary",
                        "mt-auto self-start"
                      )}
                    >
                      {t("Mehr")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
};

export default AppointmentList;
