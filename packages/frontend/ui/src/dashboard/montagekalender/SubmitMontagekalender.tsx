"use client";

import { useState } from "react";
import { CalendarPlus, MapPin, X } from "lucide-react";
import { SubmitPage } from "../submits/detail/SubmitPage";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import {
  useGetSubmitBookingQuery,
  useGetCustomerAvailabilityQuery,
  useBookSubmitMutation,
  AvailableSlot,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import {
  mapsUrl,
  powerLabel,
  workingDaysLabel,
  reservedLabel,
} from "../calendar/bookingTexts";
import { CancelBooking } from "../calendar/CancelBooking";
import { ConfirmReservation } from "../calendar/ConfirmReservation";
import { PlanModal } from "../calendar/PlanModal";
import { StatusBadge } from "../shared/page/StatusBadge";
import { labelsForCustomer } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import {
  MontageSlotCalendar,
  formatDateKey,
} from "../../shared/montage/MontageSlotCalendar";
import {
  TeamAssignmentList,
  TeamPreferenceSelect,
  useCapabilityLabel,
} from "../../shared/montage/TeamAssignmentList";

/* eslint-disable-next-line */
export interface SubmitMontagekalenderProps {
  params: { id: string };
}

/**
 * Per-Submit Montagekalender tab: shows this inquiry's booking incl. "wer macht
 * was". Montage-admins can schedule / reschedule / cancel it (reusing the main
 * PlanModal locked to this submit); the customer (or who manages the
 * project) may book it — and move their own booking — choosing an optional
 * Montageteam; everyone else sees the read-only summary.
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
  const [planOpen, setPlanOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);

  const booking = bookingRes?.data ?? null;
  const canSelfBook = !isAdmin && !!bookingRes?.canBook;
  // A Montageteam may only reserve, for itself.
  const canReserve = !isAdmin && !!bookingRes?.canReserve;
  const reserved = booking && reservedLabel(booking);

  return (
    <>
      <SubmitPage submitId={submitId}>
        <div className="max-w-3xl">
          <div className="mb-4 flex min-h-[44px] flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900">
              Montagetermin
            </h2>
            {canSelfBook && (
              <button
                type="button"
                onClick={() => setBookOpen(true)}
                className={buttonClasses("primary")}
              >
                <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                {booking ? "Termin ändern" : "Termin buchen"}
              </button>
            )}
            {(isAdmin || canReserve) && (
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className={buttonClasses(
                  // „Termin fix machen“ comes first then.
                  isAdmin && reserved ? "secondary" : "primary"
                )}
              >
                <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                {booking
                  ? "Termin ändern"
                  : isAdmin
                    ? "Termin planen"
                    : "Termin reservieren"}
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
              {reserved && (
                <div className="mb-3 text-sm text-gray-700">
                  <StatusBadge tone="warning">{reserved}</StatusBadge>
                  <p className="mt-2">
                    {isAdmin
                      ? "Hat der Kunde beauftragt? Sonst werden die Tage danach von selbst frei."
                      : "Die Tage sind bis dahin freigehalten. Fix wird der Termin mit dem Auftrag."}
                  </p>
                  {isAdmin && (
                    <div className="mt-2">
                      <ConfirmReservation bookingId={String(booking._id)} />
                    </div>
                  )}
                </div>
              )}
              <Row
                label="Zeitraum"
                value={`${formatDateKey(booking.startDate)} – ${formatDateKey(booking.endDate)}`}
              />
              <Row
                label="Dauer"
                value={workingDaysLabel(booking.workingDays?.length ?? 0)}
              />
              {/* That it is missing is a hint for the office only. */}
              {(isAdmin || !!booking.kWp) && (
                <Row label="Leistung" value={powerLabel(booking.kWp)} />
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
                  <a
                    href={mapsUrl(booking.address)}
                    target="_blank"
                    rel="noreferrer"
                    className={linkClasses}
                  >
                    {booking.address}
                  </a>
                </div>
              )}
              <div className="mt-2 border-t border-synergy-light-grey pt-2">
                {booking.assignments && booking.assignments.length > 0 ? (
                  <TeamAssignmentList
                    assignments={booking.assignments}
                    teams={booking.teams ?? []}
                    uncovered={booking.uncovered}
                    forCustomer={!isAdmin}
                  />
                ) : (
                  <Row
                    label="Teams"
                    value={
                      (booking.teams ?? []).map((t) => t.name).join(", ") ||
                      String(booking.teamCount ?? 1)
                    }
                  />
                )}
              </div>
              {!reserved && <Row label="Status" value="Bestätigt" />}

              {isAdmin && (
                <div className="mt-3">
                  <CancelBooking
                    bookingId={String(booking._id)}
                    isReservation={!!reserved}
                    onDone={refetch}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </SubmitPage>

      {bookOpen && (
        <CustomerBookingModal
          submitId={submitId}
          hasBooking={!!booking}
          onClose={(booked) => {
            setBookOpen(false);
            if (booked) refetch();
          }}
        />
      )}

      {planOpen && (
        <PlanModal
          lockedSubmitId={submitId}
          isMove={!!booking}
          currentTeamId={booking?.teams?.[0] && String(booking.teams[0]._id)}
          reserveOnly={!isAdmin}
          onClose={() => {
            setPlanOpen(false);
            refetch();
          }}
        />
      )}
    </>
  );
};

/**
 * Customer self-booking: optional Montageteam, bookable days (matched to the
 * Submit's components) and a "wer macht was" preview of the chosen day.
 */
function CustomerBookingModal({
  submitId,
  hasBooking,
  onClose,
}: {
  submitId: string;
  hasBooking: boolean;
  onClose: (booked: boolean) => void;
}) {
  const [teamId, setTeamId] = useState("");
  const [chosen, setChosen] = useState<AvailableSlot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const capLabel = useCapabilityLabel();
  const { data, isFetching, isError } = useGetCustomerAvailabilityQuery(
    { submitId, teamId: teamId || null },
    { refetchOnMountOrArgChange: true }
  );
  const [book, { isLoading: booking }] = useBookSubmitMutation();

  const slots = data?.data?.slots ?? [];
  const teams = data?.data?.teams ?? [];
  const requirements = data?.data?.requirements?.keys ?? [];
  const uncoverable = data?.data?.uncoverable ?? [];

  const confirm = async () => {
    if (!chosen) return;
    setError(null);
    const res: any = await book({
      submitId,
      startDate: chosen.startDate,
      teamId: teamId || null,
    });
    if (res?.error) {
      const code = res.error?.data?.error;
      setError(
        code === "SLOT_TAKEN"
          ? "Dieser Termin wurde gerade vergeben. Bitte wählen Sie einen anderen Tag."
          : code === "OUTSIDE_WINDOW"
            ? "Dieser Tag ist nicht mehr buchbar. Bitte wählen Sie einen anderen Tag."
            : code === "BOOKED_BY_ADMIN"
              ? "Ihr Termin wurde von unserem Team geplant. Für Änderungen kontaktieren Sie uns bitte."
              : code === "ADDRESS_MISSING"
                ? "Für den Termin fehlt noch die Projektadresse. Bitte schreiben Sie sie uns unter „Nachrichten“."
                : "Der Termin konnte nicht gebucht werden. Bitte versuchen Sie es noch einmal."
      );
      setChosen(null);
      return;
    }
    onClose(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {hasBooking ? "Montagetermin ändern" : "Montagetermin buchen"}
          </h2>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"
            aria-label="Schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {requirements.length > 0 && (
          <p className="mb-3 text-sm text-gray-600">
            Ihre Auswahl:{" "}
            {labelsForCustomer(requirements.map(capLabel)).join(", ")}
          </p>
        )}

        {teams.length > 0 && (
          <div className="mb-4">
            <TeamPreferenceSelect
              teams={teams}
              value={teamId}
              onChange={(id) => {
                setTeamId(id);
                setChosen(null);
              }}
              requirements={requirements}
            />
          </div>
        )}

        {isFetching && (
          <p className="text-sm text-gray-400">
            Verfügbare Termine werden geladen…
          </p>
        )}
        {!isFetching && isError && (
          <p className="text-sm text-red-600">
            Verfügbarkeit konnte nicht geladen werden.
          </p>
        )}
        {!isFetching && !isError && slots.length === 0 && (
          <p className="text-sm text-gray-500">
            {uncoverable.length > 0
              ? `Für ${labelsForCustomer(uncoverable.map(capLabel)).join(", ")} ist derzeit kein Montageteam online buchbar – wir melden uns mit einem Terminvorschlag.`
              : teamId
                ? "Mit diesem Montageteam ist derzeit kein Termin frei. Wählen Sie „Automatisch“ für mehr Termine."
                : "Derzeit sind keine Montagetermine verfügbar – wir melden uns mit einem Terminvorschlag."}
          </p>
        )}

        {!isFetching && slots.length > 0 && (
          <MontageSlotCalendar
            slots={slots}
            chosen={chosen?.startDate}
            onPick={(slot) => setChosen(slot as AvailableSlot)}
          />
        )}

        {chosen && (
          <div className="mt-4 rounded-xl border border-synergy-light-grey p-3">
            <p className="mb-2 text-sm font-semibold">
              {formatDateKey(chosen.startDate)} –{" "}
              {formatDateKey(chosen.endDate)}{" "}
              <span className="font-normal text-gray-500">
                ({workingDaysLabel(chosen.workingDays.length)})
              </span>
            </p>
            <TeamAssignmentList
              assignments={chosen.assignments ?? []}
              teams={teams}
              uncovered={chosen.uncovered}
              forCustomer
            />
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onClose(false)}
            className={buttonClasses("secondary")}
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={!chosen || booking}
            onClick={confirm}
            className={buttonClasses("primary")}
          >
            {booking
              ? "Wird gebucht…"
              : hasBooking
                ? "Termin verschieben"
                : "Termin verbindlich buchen"}
          </button>
        </div>
      </div>
    </div>
  );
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
