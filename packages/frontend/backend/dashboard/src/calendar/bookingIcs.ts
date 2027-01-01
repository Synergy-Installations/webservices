import type { MailAttachment } from "../helper/api/email/sendDashboardMail";
import { buildIcs } from "../scheduling/ics";
import type { BookingView } from "./bookingMail";

/**
 * The calendar file of a Montagetermin. Every file of an Anfrage has the same
 * UID and a higher SEQUENCE than the one before, so the calendar of the
 * recipient moves the entry instead of adding a second one, and removes it
 * when the appointment is cancelled. Null for reservations: nothing that may
 * still disappear belongs in a calendar.
 */
export function bookingCalendarFile(
  view: BookingView,
  { sequence, forCustomer }: { sequence: number; forCustomer: boolean }
): MailAttachment | null {
  const isCancelled = view.kind === "cancelled";
  if (
    view.isReservation ||
    !["booked", "rescheduled", "cancelled"].includes(view.kind)
  ) {
    return null;
  }
  const who = view.customerName || "Kunde";
  const description = forCustomer
    ? [
        `Arbeitstage: ${view.workingDays.map(day).join(", ")}`,
        `Team: ${view.teams.map((team) => team.name).join(", ")}`,
      ]
    : [
        `Arbeitstage: ${view.workingDays.map(day).join(", ")}`,
        view.size
          ? `Umfang: ${view.size}`
          : view.kWp
            ? `Leistung: ${view.kWp} kWp`
            : "",
        view.phone ? `Telefon: ${view.phone}` : "",
        view.equipment?.length ? `Geräte: ${view.equipment.join(", ")}` : "",
      ];
  const method = isCancelled ? "CANCEL" : "PUBLISH";
  const ics = buildIcs(
    "Montagetermin",
    [
      {
        uid: `montage-${view.submitId}@synergie.cc`,
        startKey: view.startDate,
        endKey: view.endDate,
        summary: forCustomer
          ? `Montage durch ${view.shortName}`
          : `Montage: ${who}`,
        location: view.address || undefined,
        description: description.filter(Boolean).join("\n"),
        sequence,
        isCancelled,
        // A calendar file needs an address here.
        ...(view.office
          ? { organizer: { name: view.company, email: view.office } }
          : {}),
      },
    ],
    method
  );
  return {
    filename: isCancelled ? "Montagetermin-abgesagt.ics" : "Montagetermin.ics",
    content: Buffer.from(ics, "utf8"),
    contentType: `text/calendar; charset=utf-8; method=${method}`,
  };
}

const day = (key: string) => key.split("-").reverse().join(".");
