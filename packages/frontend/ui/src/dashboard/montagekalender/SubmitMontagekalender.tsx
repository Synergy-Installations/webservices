"use client";

import { useState } from "react";
import { CalendarPlus, MapPin } from "lucide-react";
import { SubmitPage } from "../submits/detail/SubmitPage";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import {
  useGetSubmitBookingQuery,
  useCancelBookingMutation,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { PlanModal } from "@com.synergy/frontend-ui/Montagekalender";

/* eslint-disable-next-line */
export interface SubmitMontagekalenderProps {
  params: { id: string };
}

/**
 * Per-Submit Montagekalender tab: shows this inquiry's booking. Montage-admins
 * can schedule / reschedule / cancel it (reusing the main PlanModal locked to
 * this submit); non-admin members see the read-only summary.
 */
export const SubmitMontagekalender = (props: SubmitMontagekalenderProps) => {
  const { params } = props;
  const submitId = params.id;

  // Planning is reserved for Montage-admins; everyone else who may read the
  // Submit (customer, members) gets the read-only summary.
  const { isMontageAdmin: isAdmin } = useAccess();

  const {
    data: bookingRes,
    isFetching,
    isError,
    refetch,
  } = useGetSubmitBookingQuery(submitId);
  const [cancelBooking, { isLoading: cancelling }] = useCancelBookingMutation();
  const [planOpen, setPlanOpen] = useState(false);

  const booking = bookingRes?.data ?? null;
  const mapsUrl = booking?.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        booking.address
      )}`
    : null;

  return (
    <>
      <SubmitPage submitId={submitId}>
        <div className="max-w-3xl">
          <div className="mb-4 flex min-h-[44px] flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Montagetermin</h2>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className={buttonClasses("primary")}
              >
                <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                {booking ? "Termin ändern" : "Termin planen"}
              </button>
            )}
          </div>

          {isFetching && (
            <p role="status" className="text-sm text-gray-600">
              Termin wird geladen…
            </p>
          )}

          {!isFetching && isError && (
            <p role="alert" className="text-sm text-red-700">
              Der Montagetermin konnte nicht geladen werden.
            </p>
          )}

          {!isFetching && !isError && !booking && (
            <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600 shadow-sm sm:p-5">
              Für diese Anfrage ist noch kein Montagetermin geplant.
            </p>
          )}

          {booking && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
              <Row
                label="Zeitraum"
                value={`${formatDateKey(booking.startDate)} – ${formatDateKey(booking.endDate)}`}
              />
              <Row
                label="Arbeitstage"
                value={String(booking.workingDays?.length ?? "")}
              />
              {typeof booking.kWp === "number" && (
                <Row label="Leistung" value={`${booking.kWp} kWp`} />
              )}
              {booking.components && booking.components.length > 0 && (
                <Row
                  label="Komponenten"
                  value={booking.components.join(", ")}
                />
              )}
              {booking.address && (
                <div className="flex items-start gap-1 py-1 text-sm">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-gray-500"
                    aria-hidden="true"
                  />
                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={linkClasses}
                    >
                      {booking.address}
                    </a>
                  ) : (
                    <span>{booking.address}</span>
                  )}
                </div>
              )}
              <Row label="Teams" value={String(booking.teamCount ?? 1)} />
              <Row
                label="Status"
                value={
                  booking.status === "confirmed" ? "Bestätigt" : booking.status
                }
              />

              {isAdmin && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={async () => {
                    if (!window.confirm("Montagetermin wirklich stornieren?"))
                      return;
                    await cancelBooking(String(booking._id));
                    refetch();
                  }}
                  className={buttonClasses("danger", "mt-3 w-full sm:w-auto")}
                >
                  Termin stornieren
                </button>
              )}
            </div>
          )}
        </div>
      </SubmitPage>

      {planOpen && (
        <PlanModal
          lockedSubmitId={submitId}
          onClose={() => {
            setPlanOpen(false);
            refetch();
          }}
        />
      )}
    </>
  );
};

/** "2026-12-03" → "03.12.2026" */
function formatDateKey(key: string): string {
  const [y, m, d] = key.split("-");
  return y && m && d ? `${d}.${m}.${y}` : key;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 py-1 text-sm">
      <span className="text-gray-600">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

export default SubmitMontagekalender;
