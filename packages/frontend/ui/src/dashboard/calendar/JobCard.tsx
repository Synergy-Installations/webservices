"use client";

import { useState } from "react";
import { FileText, MapPin, Phone } from "lucide-react";
import {
  useGetSubstitutesQuery,
  useReassignBookingMutation,
  useSetBookingEquipmentMutation,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import type { CalendarBooking } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { formatDays } from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { formatDateKey } from "../../shared/montage/MontageSlotCalendar";
import { TeamAssignmentList } from "../../shared/montage/TeamAssignmentList";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import {
  bookingProblem,
  mapsUrl,
  sizeLabel,
  reservedLabel,
  responseOf,
  workingDaysLabel,
} from "./bookingTexts";
import { CancelBooking } from "./CancelBooking";
import { ConfirmReservation } from "./ConfirmReservation";
import { EquipmentPicker, takenOf, useEquipmentFor } from "./EquipmentPicker";
import { MAILS_FAILED } from "./InformCustomer";
import { PanelRow, SidePanel } from "./SidePanel";
import { TeamAnswer } from "./TeamAnswer";
import { useT } from "../shared/language/useT";

type TeamLike = { _id: unknown; name: string; color?: string };
type EquipmentLike = { _id: unknown; name: string; color: string };

/** „Reserviert bis …“, „Bitte bestätigen“, „Team hat abgelehnt“ */
export const BookingBadges = ({
  booking,
  teamId,
  isOffice,
}: {
  booking: CalendarBooking;
  teamId: string;
  isOffice: boolean;
}) => {
  const t = useT();
  const reserved = reservedLabel(booking);
  const response = responseOf(booking.teamResponses, teamId);
  if (!reserved && !response) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {reserved && <StatusBadge tone="warning">{t(reserved)}</StatusBadge>}
      {response?.status === "pending" && (
        <StatusBadge tone="info">
          {t(isOffice ? "Team hat noch nicht geantwortet" : "Bitte bestätigen")}
        </StatusBadge>
      )}
      {response?.status === "accepted" && (
        <StatusBadge tone="success">
          {t(isOffice ? "Team hat zugesagt" : "Zugesagt")}
        </StatusBadge>
      )}
      {response?.status === "declined" && (
        <StatusBadge tone="warning">
          {t(isOffice ? "Team hat abgelehnt" : "Abgelehnt")}
        </StatusBadge>
      )}
    </div>
  );
};

/** Address, telephone and documents, large enough to tap on a phone. */
export const ContactLinks = ({ booking }: { booking: CalendarBooking }) => {
  const t = useT();
  const { isOn } = useFeatures();
  const line = `flex min-h-[44px] items-center gap-2 text-sm ${linkClasses}`;
  return (
    <>
      {booking.address && (
        <a
          href={mapsUrl(booking.address)}
          target="_blank"
          rel="noreferrer"
          className={line}
        >
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          {booking.address}
        </a>
      )}
      {booking.phone && (
        <a href={`tel:${booking.phone.replace(/\s/g, "")}`} className={line}>
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          {booking.phone}
        </a>
      )}
      {booking.canOpenSubmit && (
        <Link
          href={`/dashboard/submits/${booking.inquiryId}/${isOn("workDocuments") ? "unterlagen" : "vaults"}`}
          className={line}
        >
          <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("Unterlagen")}
        </Link>
      )}
    </>
  );
};

/** One appointment with everything there is to do about it. */
export const JobCard = ({
  booking,
  teamId,
  teams,
  equipment,
  isOffice,
  onChange,
  onClose,
}: {
  booking: CalendarBooking;
  /** The team it was opened for. */
  teamId: string;
  teams: TeamLike[];
  /** Geräte of the shown bookings. */
  equipment: EquipmentLike[];
  isOffice: boolean;
  /** „Verschieben“ */
  onChange: () => void;
  onClose: () => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const id = String(booking._id);
  const isReserved = booking.status === "reserved";
  const response = responseOf(booking.teamResponses, teamId);
  const ownEquipment = equipment.filter((entry) =>
    (booking.equipmentIds ?? []).map(String).includes(String(entry._id))
  );
  const effort = booking.effort;

  return (
    <SidePanel
      title={booking.customerName || t("Termin")}
      onClose={onClose}
      wide
    >
      <div className="flex flex-col gap-4">
        <BookingBadges booking={booking} teamId={teamId} isOffice={isOffice} />

        {!isOffice && response?.status === "pending" && (
          <TeamAnswer bookingId={id} />
        )}
        {isOffice && isReserved && (
          <div className="text-sm text-gray-700">
            <p className="mb-2">
              {t(
                "Hat der Kunde beauftragt? Sonst werden die Tage danach von selbst frei."
              )}
            </p>
            <ConfirmReservation bookingId={id} />
          </div>
        )}
        {isOffice && response?.status === "declined" && (
          <Declined
            bookingId={id}
            teamId={teamId}
            reason={response.reason ?? ""}
            onDone={onClose}
          />
        )}

        <div>
          <PanelRow label={t("Zeitraum")}>
            {formatDateKey(booking.startDate)} –{" "}
            {formatDateKey(booking.endDate)}
          </PanelRow>
          <PanelRow label={t("Dauer")}>
            {t(workingDaysLabel(booking.workingDays?.length ?? 0))}
          </PanelRow>
          {isOffice &&
            effort &&
            (effort.fixedDays || effort.parts.length > 0) && (
              <PanelRow label={t("Aufwand")}>
                {effort.fixedDays
                  ? t("Vom Büro festgelegt")
                  : effort.parts
                      .map(
                        (part) =>
                          `${t(part.label)} + ${t(formatDays(part.days))}`
                      )
                      .join(", ")}
              </PanelRow>
            )}
          <PanelRow label={booking.size ? t("Auftrag") : t("Leistung")}>
            {t(sizeLabel(booking))}
          </PanelRow>
          {booking.components?.length > 0 && (
            <PanelRow label={t("Komponenten")}>
              {booking.components.join(", ")}
            </PanelRow>
          )}
          {ownEquipment.length > 0 && (
            <PanelRow label={t("Geräte")}>
              {ownEquipment.map((entry) => entry.name).join(", ")}
            </PanelRow>
          )}
          {booking.email && (
            <PanelRow label={t("E-Mail")}>
              <a href={`mailto:${booking.email}`} className={linkClasses}>
                {booking.email}
              </a>
            </PanelRow>
          )}
          <ContactLinks booking={booking} />
        </div>

        {(booking.assignments ?? []).length > 0 ? (
          <div className="border-t border-gray-100 pt-3">
            <TeamAssignmentList
              assignments={booking.assignments as any}
              teams={teams as any}
              uncovered={booking.uncovered}
              highlightTeamId={isOffice ? null : teamId}
            />
          </div>
        ) : (
          <PanelRow label={t("Team")}>
            {teams.find((team) => String(team._id) === teamId)?.name ??
              t("Montageteam")}
          </PanelRow>
        )}

        {isOffice && (
          <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
            <button
              type="button"
              onClick={onChange}
              className={buttonClasses("secondary")}
            >
              {t("Verschieben oder ändern")}
            </button>
            <CancelBooking
              bookingId={id}
              isReservation={isReserved}
              onDone={onClose}
            />
          </div>
        )}
        {!isOffice && booking.mayRelease && (
          <CancelBooking
            bookingId={id}
            isReservation
            mayInform={false}
            onDone={onClose}
          />
        )}

        {isOffice && (
          <details className="border-t border-gray-100 pt-1">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-gray-900">
              {t("Mehr")}
            </summary>
            <div className="flex flex-col gap-4 pb-4">
              <ExchangeTeam
                bookingId={id}
                teamId={teamId}
                options={teams
                  .filter((team) => String(team._id) !== teamId)
                  .map((team) => ({
                    _id: String(team._id),
                    label: team.name,
                  }))}
                onDone={onClose}
              />
              {isOn("equipment") && <EditEquipment booking={booking} />}
              {isOn("teamConfirmation") && response?.status !== "accepted" && (
                <div>
                  <p className="mb-2 text-sm text-gray-700">
                    {t("Das Team hat am Telefon geantwortet?")}
                  </p>
                  <TeamAnswer bookingId={id} teamId={teamId} />
                </div>
              )}
            </div>
          </details>
        )}
      </div>
    </SidePanel>
  );
};

/** The no of a team, and who could come instead. */
const Declined = ({
  bookingId,
  teamId,
  reason,
  onDone,
}: {
  bookingId: string;
  teamId: string;
  reason: string;
  onDone: () => void;
}) => {
  const t = useT();
  const { data, isLoading, isError } = useGetSubstitutesQuery(
    { id: bookingId, teamId },
    { refetchOnMountOrArgChange: true }
  );
  const teams = data?.data ?? [];
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {reason && <p className="mb-2">{t(`Grund: ${reason}`)}</p>}
      {isLoading ? (
        <p role="status">{t("Freie Teams werden gesucht…")}</p>
      ) : isError ? (
        <p>{t("Freie Teams konnten nicht geladen werden.")}</p>
      ) : teams.length ? (
        <ExchangeTeam
          bookingId={bookingId}
          teamId={teamId}
          label={t("An diesen Tagen frei")}
          options={teams.map(({ _id, name, lacks }) => ({
            _id,
            label: lacks.length
              ? t(`${name} (ohne ${lacks.join(", ")})`)
              : name,
          }))}
          onDone={onDone}
        />
      ) : (
        <p>
          {t("An diesen Tagen ist kein anderes Team frei. Bitte verschieben.")}
        </p>
      )}
    </div>
  );
};

const ExchangeTeam = ({
  bookingId,
  teamId,
  options,
  label = "Anderes Team",
  onDone,
}: {
  bookingId: string;
  teamId: string;
  options: { _id: string; label: string }[];
  label?: string;
  onDone: () => void;
}) => {
  const t = useT();
  const { isOn } = useFeatures();
  const [exchange, { isLoading }] = useReassignBookingMutation();
  const [toTeamId, setToTeamId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  if (!options.length) return null;
  return (
    <div className="text-sm">
      <label>
        <span className="mb-1 block font-medium">{label}</span>
        <select
          value={toTeamId}
          disabled={isLoading}
          onChange={(event) => setToTeamId(event.target.value)}
          className={inputClasses}
        >
          <option value="">{t("Bitte wählen")}</option>
          {options.map((option) => (
            <option key={option._id} value={option._id}>
              {t(option.label)}
            </option>
          ))}
        </select>
      </label>
      {toTeamId && (
        <div className="mt-2">
          {isOn("bookingMails") && (
            <p className="mb-2">{t("Beide Teams bekommen eine E-Mail.")}</p>
          )}
          <button
            type="button"
            disabled={isLoading}
            onClick={async () => {
              setProblem(null);
              const result = await exchange({
                id: bookingId,
                fromTeamId: teamId,
                toTeamId,
              });
              if ("error" in result) {
                setProblem(
                  bookingProblem(
                    result.error,
                    "Nicht gespeichert. Bitte versuchen Sie es noch einmal."
                  )
                );
              } else if (result.data?.data?.mailsFailed) {
                setToTeamId("");
                setProblem(MAILS_FAILED);
              } else onDone();
            }}
            className={buttonClasses("secondary")}
          >
            {t(isLoading ? "Einen Moment…" : "Team tauschen")}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-700">
          {t(problem)}
        </p>
      )}
    </div>
  );
};

const EditEquipment = ({ booking }: { booking: CalendarBooking }) => {
  const t = useT();
  const [save, { isLoading: isSaving }] = useSetBookingEquipmentMutation();
  const stored = (booking.equipmentIds ?? []).map(String);
  const [chosen, setChosen] = useState(stored);
  const [message, setMessage] = useState<string | null>(null);
  const { equipment, isError } = useEquipmentFor(
    { days: booking.workingDays, submitId: String(booking.inquiryId) },
    { skip: false }
  );
  const taken = takenOf(equipment, chosen);
  const isChanged = [...chosen].sort().join() !== [...stored].sort().join();
  if (isError) {
    return (
      <p className="text-sm text-gray-700">
        {t("Die Geräte konnten nicht geladen werden.")}
      </p>
    );
  }
  return (
    <div className="text-sm">
      <EquipmentPicker
        equipment={equipment}
        chosen={chosen}
        onChange={(next) => {
          setChosen(next);
          setMessage(null);
        }}
      />
      {isChanged && (
        <button
          type="button"
          disabled={isSaving || taken.length > 0}
          onClick={async () => {
            const result = await save({
              id: String(booking._id),
              equipmentIds: chosen,
            });
            setMessage(
              "error" in result
                ? bookingProblem(
                    result.error,
                    "Nicht gespeichert. Bitte versuchen Sie es noch einmal."
                  )
                : null
            );
          }}
          className={buttonClasses("secondary", "mt-2")}
        >
          {t("Geräte speichern")}
        </button>
      )}
      {message && (
        <p role="alert" className="mt-2 text-red-700">
          {t(message)}
        </p>
      )}
    </div>
  );
};

export default JobCard;
