/**
 * Mails about a Montagetermin to the customer (and everyone who takes part in
 * the Anfrage), to each Montageteam and to the office, with a calendar file.
 * One mail each, so nobody sees the others' addresses. Never throws: a mail
 * that fails must not undo a booking; the caller learns how many failed.
 */
import { isValidObjectId } from "mongoose";
import Booking from "../db/models/booking";
import Equipment from "../db/models/equipment";
import MontageTeamApplication from "../db/models/montageTeamApplication";
import Submit from "../db/models/submit";
import Team from "../db/models/team";
import User from "../db/models/user";
import {
  MailAttachment,
  sendDashboardMail,
} from "../helper/api/email/sendDashboardMail";
import type { MailContent } from "../helper/api/email/invitationMail";
import {
  type CompanyIdentity,
  companyIdentity,
  siteOrigin,
} from "../platform/companyIdentity";
import { noteFailure } from "../closing/noteFailure";
import { mailLook } from "../companies/lookStore";
import { membersById, membersOfTeams } from "../platform/companyMembers";
import { workingGuests } from "../portal/assignmentStore";
import { isFeatureOn } from "../platform/featureStore";
import { isEmail } from "../platform/inputs";
import { TimeLimitError, timeLimit } from "../platform/timeLimit";
import { pushBooking } from "../push/bookingNotices";
import {
  extractRequirements,
  labelsForCustomer,
} from "../scheduling/capabilities";
import { extractSubmitFields } from "../scheduling/submitFields";
import { tradeTitle } from "../services/capabilities";
import { sizesOfBookings } from "../services/serviceStore";
import {
  BookingMailKind,
  BookingView,
  customerMail,
  teamMail,
} from "./bookingMail";
import { bookingCalendarFile } from "./bookingIcs";
import { ownText } from "../builder/ownText";
import type { TextKey } from "../builder/texts";

export type { BookingMailKind } from "./bookingMail";

/** „Eigene Texte“ of what the customer gets. */
const CUSTOMER_TEXTS = {
  booked: "appointmentBooked",
  rescheduled: "appointmentRescheduled",
  cancelled: "appointmentCancelled",
  reserved: "appointmentReserved",
  reminder: "appointmentReminder",
  expired: "appointmentExpired",
} as const satisfies Record<Exclude<BookingMailKind, "declined">, TextKey>;

export interface BookingMailOptions {
  kind: BookingMailKind;
  /** The booking this one replaces: „Bisher“, and teams that are out. */
  previousId?: unknown;
  /** Before a team was exchanged; only the two teams get a mail. */
  exchangedTeam?: { from: string; to: string };
  /** Without: what was chosen for this appointment. */
  informCustomer?: boolean;
  /** A visitor typed it, and nobody has checked the e-mail address yet. */
  hideAddressFromCustomer?: boolean;
  declined?: { teamId: string; reason: string };
  /** For the office, e.g. which teams could come instead. */
  notes?: string[];
  /** Clerk id of who did it: gets no notification on the own phone. */
  byUserId?: string;
}

export interface MailCount {
  sent: number;
  failed: number;
}

/** So many at a time; the mail server refuses more. */
const PARALLEL = 3;
const MAX_WAIT_MS = 20_000;

interface Mail {
  to: string;
  content: MailContent;
  attachments: MailAttachment[];
}

/** The mails, and the notifications of the app (push/bookingNotices.ts). */
export async function sendBookingMails(
  bookingId: unknown,
  options: BookingMailOptions
): Promise<MailCount> {
  const [count] = await Promise.all([
    sendMails(bookingId, options),
    pushBooking(String(bookingId), options),
  ]);
  return count;
}

async function sendMails(
  bookingId: unknown,
  options: BookingMailOptions
): Promise<MailCount> {
  const count: MailCount = { sent: 0, failed: 0 };
  try {
    if (!(await isFeatureOn("bookingMails"))) return count;
    const mails = await prepare(String(bookingId), options);
    const within = timeLimit(MAX_WAIT_MS);
    const queue = [...mails];
    const tooSlow: TimeLimitError[] = [];
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let mail = queue.shift(); mail; mail = queue.shift()) {
          const { to, content, attachments } = mail;
          try {
            await within(() => sendDashboardMail(to, content, attachments));
            count.sent++;
          } catch (error) {
            count.failed++;
            console.error("BOOKING_MAIL_FAILED", error);
            if (error instanceof TimeLimitError) tooSlow.push(error);
          }
        }
      })
    );
    // A mail that is refused is in the Fehlerbericht already.
    if (tooSlow.length) await noteFailed(bookingId, tooSlow[0]);
  } catch (error) {
    count.failed++;
    console.error("BOOKING_MAILS_FAILED", error);
    await noteFailed(bookingId, error);
  }
  return count;
}

/** For the Fehlerbericht, with the Anfrage if it can still be read. */
async function noteFailed(bookingId: unknown, error: unknown): Promise<void> {
  const booking = await Booking.findById(bookingId)
    .select({ inquiryId: 1 })
    .lean<{ inquiryId?: unknown }>()
    .catch(() => null);
  await noteFailure(
    "appointmentMail",
    error,
    booking?.inquiryId ? String(booking.inquiryId) : null
  );
}

/**
 * For a preview, before anything is booked: can the customer be reached, and
 * which of these teams. The office always gets one. Null: no mails go out.
 */
export async function bookingMailAudience(
  submitId: string,
  teamIds: string[]
): Promise<{ hasCustomer: boolean; teamIds: string[] } | null> {
  if (!(await isFeatureOn("bookingMails"))) return null;
  const submit = await Submit.findById(submitId)
    .select({ emailAddress: 1, members: 1, data: 1, manual: 1 })
    .lean<any>();
  const company = await companyIdentity();
  const [customers, teams] = await Promise.all([
    customerAddresses(
      { email: extractSubmitFields(submit).email },
      submit,
      company
    ),
    teamAddresses(teamIds, company),
  ]);
  return {
    hasCustomer: customers.size > 0,
    teamIds: teamIds.filter((id) => !!teams.get(id)?.size),
  };
}

/** After planning or moving: which mail it is follows from the bookings. */
export async function sendPlacedMails(
  { bookingId, previousId }: { bookingId: unknown; previousId?: unknown },
  options: Pick<
    BookingMailOptions,
    "informCustomer" | "hideAddressFromCustomer" | "byUserId"
  > = {}
): Promise<MailCount> {
  return sendBookingMails(bookingId, {
    kind: previousId ? "rescheduled" : "booked",
    previousId,
    ...options,
  });
}

/* ---------------------------------------------------------------- data -- */

/** The office gets its own mail, not that of a customer or team. */
const normalize = (
  value: unknown,
  { office }: CompanyIdentity
): string | null => {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return isEmail(email) && email !== office?.toLowerCase() ? email : null;
};

async function prepare(
  bookingId: string,
  options: BookingMailOptions
): Promise<Mail[]> {
  if (!isValidObjectId(bookingId)) return [];
  const [booking, previous] = await Promise.all([
    Booking.findById(bookingId).lean<any>(),
    options.previousId
      ? Booking.findById(options.previousId).lean<any>()
      : null,
  ]);
  if (!booking) return [];

  const company = await companyIdentity();
  const [site, look] = await Promise.all([siteOrigin(), mailLook()]);
  const { exchangedTeam } = options;
  const teamIds: string[] = (booking.teamIds ?? []).map(String);
  const oldTeamIds: string[] = exchangedTeam
    ? [exchangedTeam.from]
    : (previous?.teamIds ?? []).map(String);
  const allTeamIds = Array.from(new Set([...teamIds, ...oldTeamIds]));
  const [submit, teams, addresses, equipment, asksTeams, sizeOf] =
    await Promise.all([
      Submit.findById(booking.inquiryId)
        .select({ emailAddress: 1, members: 1, data: 1, manual: 1 })
        .lean<any>(),
      Team.find({ _id: { $in: allTeamIds } })
        .select({ name: 1, color: 1 })
        .lean<any[]>(),
      teamAddresses(allTeamIds, company),
      loadEquipmentNames(booking, previous),
      isFeatureOn("teamConfirmation"),
      sizesOfBookings(previous ? [booking, previous] : [booking]),
    ]);
  const teamName = (id: string) =>
    teams.find((team) => String(team._id) === id)?.name ?? "Montageteam";

  // „Placed“ mails: a reservation, a fixed appointment, or a moved one.
  const isMove = options.kind === "rescheduled";
  const wasFixed = !!previous && !previous.reservedUntil;
  const kind: BookingMailKind =
    (options.kind === "booked" || isMove) && booking.status === "reserved"
      ? "reserved"
      : isMove && !wasFixed
        ? "booked"
        : options.kind;

  // The booking keeps keys ("komponenten:paneele"); people read the names.
  const { labels } = extractRequirements(submit?.data);
  const viewOf = (source: any, change: Partial<BookingView>): BookingView => ({
    kind,
    submitId: String(source.inquiryId),
    customerName: source.customerName ?? "",
    phone: source.phone ?? "",
    email: source.email ?? "",
    address: source.address ?? "",
    kWp: Number(source.kWp) || 0,
    size: sizeOf(source),
    startDate: source.startDate,
    endDate: source.endDate,
    workingDays: source.workingDays ?? [],
    teams: (source.teamIds ?? []).map(String).map((id: string) => {
      const part = (source.assignments ?? []).find(
        (entry: any) => String(entry.teamId) === id
      );
      return {
        id,
        name: teamName(id),
        color: teams.find((team) => String(team._id) === id)?.color ?? "",
        labels: (part?.labels?.length ? part.labels : part?.capabilities) ?? [],
      };
    }),
    uncovered: (source.uncovered ?? []).map(
      (key: string) => labels[key] ?? tradeTitle(key) ?? key
    ),
    isReservation: !!source.reservedUntil,
    reservedUntil: source.reservedUntil,
    equipment: equipment.now,
    asksTeams,
    company: company.name,
    shortName: company.shortName,
    isOperator: company.isOperator,
    look,
    office: company.office ?? "",
    site,
    ...change,
  });
  const moved =
    previous &&
    (previous.startDate !== booking.startDate ||
      previous.endDate !== booking.endDate)
      ? { startDate: previous.startDate, endDate: previous.endDate }
      : null;
  const view = viewOf(booking, {
    previous: moved,
    notes: [
      ...(options.notes ?? []),
      ...(booking.bookedBy === "customer" && equipment.lost.length
        ? [
            `Der Kunde hat den Termin selbst verschoben. An den neuen Tagen schon vergeben und deshalb nicht mehr dabei: ${equipment.lost.join(", ")}.`,
          ]
        : []),
    ],
    declined: options.declined
      ? {
          team: teamName(options.declined.teamId),
          reason: options.declined.reason,
        }
      : null,
  });

  const forTeams = await ownText("appointmentTeam");
  const mails: Mail[] = [];
  const add = (
    recipients: Iterable<string>,
    content: MailContent,
    about: BookingView,
    forCustomer = false
  ) => {
    const file = bookingCalendarFile(about, {
      sequence: booking.calendarSequence ?? 0,
      forCustomer,
    });
    for (const to of Array.from(recipients)) {
      mails.push({ to, content, attachments: file ? [file] : [] });
    }
  };

  const informsCustomer =
    options.informCustomer ?? booking.informCustomer ?? true;
  if (informsCustomer && kind !== "declined" && !exchangedTeam) {
    const forCustomer: BookingView = {
      ...view,
      address: options.hideAddressFromCustomer ? "" : view.address,
      teams: view.teams.map((team) => ({
        ...team,
        labels: labelsForCustomer(team.labels),
      })),
      uncovered: labelsForCustomer(view.uncovered),
    };
    add(
      await customerAddresses(booking, submit, company),
      customerMail(forCustomer, await ownText(CUSTOMER_TEXTS[kind])),
      forCustomer,
      true
    );
  }

  if (kind !== "declined") {
    for (const teamId of allTeamIds) {
      const recipients = addresses.get(teamId) ?? [];
      const isIn = teamIds.includes(teamId);
      if (exchangedTeam && teamId !== exchangedTeam.to && isIn) continue;
      if (!isIn) {
        // No longer part of it: for this team the old days are cancelled.
        const old = viewOf(previous ?? booking, {
          kind: "cancelled",
          previous: null,
          ...(exchangedTeam
            ? {
                teams: [
                  { id: teamId, name: teamName(teamId), color: "", labels: [] },
                ],
              }
            : {}),
        });
        add(recipients, teamMail(old, teamId, forTeams), old);
        continue;
      }
      const isNew =
        exchangedTeam?.to === teamId ||
        (kind === "rescheduled" && !oldTeamIds.includes(teamId));
      const own: BookingView = isNew
        ? {
            ...view,
            kind: booking.status === "reserved" ? "reserved" : "booked",
            previous: null,
          }
        : view;
      add(recipients, teamMail(own, teamId, forTeams), own);
    }
  }
  if (!exchangedTeam && company.office) {
    add([company.office], teamMail(view, null, forTeams), view);
  }
  return mails;
}

/**
 * The customer and whoever is with them on the Anfrage. Not the person who
 * wrote it down, and nobody who works for the company or for one of its
 * Subfirmen: they are members too, but it is not their appointment.
 */
async function customerAddresses(
  booking: any,
  submit: any,
  company: CompanyIdentity
): Promise<Set<string>> {
  const writtenDownBy = submit?.manual?.createdBy?.dbUserId;
  const memberIds = (submit?.members ?? [])
    .map((member: any) => member?.userUid)
    .filter(
      (id: unknown) =>
        id && isValidObjectId(String(id)) && String(id) !== writtenDownBy
    );
  const [ofCompany, guests] = await Promise.all([
    membersById(memberIds),
    memberIds.length ? workingGuests(booking.inquiryId) : new Set<string>(),
  ]);
  const others = memberIds.filter(
    (id: unknown) => !ofCompany.has(String(id)) && !guests.has(String(id))
  );
  const members = others.length
    ? await User.find({ _id: { $in: others } })
        .select({ emailAddress: 1 })
        .lean<any[]>()
    : [];
  return new Set(
    [
      booking.email,
      submit?.emailAddress,
      ...members.map((user) => user.emailAddress),
    ]
      .map((email) => normalize(email, company))
      .filter((email): email is string => !!email)
  );
}

/** Members of each team and the contact of its application. */
async function teamAddresses(
  teamIds: string[],
  company: CompanyIdentity
): Promise<Map<string, Set<string>>> {
  const members = await membersOfTeams(teamIds);
  const [users, applications] = await Promise.all([
    members.length
      ? User.find({ _id: { $in: members.map((member) => member.userId) } })
          .select({ emailAddress: 1 })
          .lean<any[]>()
      : [],
    MontageTeamApplication.find({
      teamId: { $in: teamIds },
      status: "approved",
    })
      .select({ email: 1, teamId: 1 })
      .lean<any[]>(),
  ]);
  const addressOf = new Map(
    users.map((user) => [String(user._id), user.emailAddress])
  );
  const byTeam = new Map(teamIds.map((id) => [id, new Set<string>()]));
  for (const [teamId, address] of [
    ...members.map((member) => [
      member.montageTeamId,
      addressOf.get(member.userId),
    ]),
    ...applications.map((entry) => [entry.teamId, entry.email]),
  ]) {
    const email = normalize(address, company);
    if (email) byTeam.get(String(teamId))?.add(email);
  }
  return byTeam;
}

async function loadEquipmentNames(
  booking: any,
  previous: any
): Promise<{ now: string[]; lost: string[] }> {
  const now: string[] = (booking.equipmentIds ?? []).map(String);
  const before: string[] = (previous?.equipmentIds ?? []).map(String);
  if (!now.length && !before.length) return { now: [], lost: [] };
  const entries = await Equipment.find({ _id: { $in: [...now, ...before] } })
    .select({ name: 1 })
    .lean<any[]>();
  const names = (ids: string[]) =>
    entries
      .filter((entry) => ids.includes(String(entry._id)))
      .map((entry) => entry.name);
  return {
    now: names(now),
    lost: names(before.filter((id) => !now.includes(id))),
  };
}
