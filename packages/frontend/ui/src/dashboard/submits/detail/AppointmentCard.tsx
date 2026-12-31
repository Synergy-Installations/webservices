"use client";

import { CalendarDays } from "lucide-react";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { useGetSubmitBookingQuery } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { Card } from "../../shared/page/Card";
import { linkClasses } from "../../shared/page/classes";
import { StatusBadge } from "../../shared/page/StatusBadge";
import { reservedLabel } from "../../calendar/bookingTexts";
import { periodLabel } from "../answers/readAnswers";
import { useT } from "../../shared/language/useT";

/** The Montagetermin, if there is one. */
export const AppointmentCard = ({
  submitId,
  className,
}: {
  submitId: string;
  className?: string;
}) => {
  const t = useT();
  const { data, isLoading, isError } = useGetSubmitBookingQuery(submitId);
  const booking = data?.data ?? null;

  return (
    <Card
      title={t("Montagetermin")}
      icon={CalendarDays}
      className={className}
      action={
        <Link
          href={`/dashboard/submits/${submitId}/montagekalender`}
          className={`inline-flex min-h-[44px] items-center text-sm ${linkClasses}`}
        >
          {t("Zum Termin")}
        </Link>
      }
    >
      {isLoading ? (
        <p className="text-sm text-gray-600">{t("Termin wird geladen…")}</p>
      ) : isError ? (
        <p className="text-sm text-gray-600">
          {t("Der Termin konnte nicht geladen werden.")}
        </p>
      ) : booking ? (
        <>
          <p className="text-lg font-semibold text-gray-900">
            {t(periodLabel(booking.startDate, booking.endDate))}
          </p>
          {reservedLabel(booking) && (
            <StatusBadge tone="warning">
              {t(reservedLabel(booking))}
            </StatusBadge>
          )}
        </>
      ) : (
        <p className="text-gray-700">{t("Noch kein Termin geplant.")}</p>
      )}
    </Card>
  );
};

export default AppointmentCard;
