/**
 * Notifications about a Montagetermin: for the Montageteams, for the office
 * and for the people on the Anfrage. The same rules as for the mails
 * (calendar/sendBookingMails.ts), but independent of their switch.
 */
import { isValidObjectId } from "mongoose";
import {
  hasAnyRight,
  MemberAccessShape,
  MONTAGE_ADMIN_RIGHTS,
  STAFF_RIGHTS,
} from "../auth/access";
import { readerIds } from "../auth/participants";
import type { BookingMailOptions } from "../calendar/sendBookingMails";
import Booking from "../db/models/booking";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { type NoticeKind, noticeOf } from "./notice";
import { mayPush, sendPush } from "./sendPush";

/** At most so many people from the office. */
const MAX_OFFICE = 20;

export interface BookingAudiences {
  /** By id of the Montageteam. */
  teams: Map<string, NoticeKind>;
  office?: NoticeKind;
  customer?: NoticeKind;
}

/** Who hears what about a change — pure. */
export function bookingAudiences(input: {
  kind: BookingMailOptions["kind"];
  teamIds: readonly string[];
  /** Of the appointment before, if it was moved. */
  previousTeamIds?: readonly string[];
  /** The appointment before was only reserved. */
  wasReserved?: boolean;
  exchangedTeam?: { from: string; to: string };
  informsCustomer: boolean;
}): BookingAudiences {
  const { kind, teamIds, previousTeamIds = [], exchangedTeam } = input;
  if (exchangedTeam) {
    return {
      teams: new Map([
        [exchangedTeam.from, "bookingCancelled"],
        [exchangedTeam.to, "bookingNew"],
      ]),
    };
  }
  if (kind === "declined") {
    return { teams: new Map(), office: "bookingDeclined" };
  }
  // The end of a reservation is only for the mails.
  if (kind === "reminder" || kind === "expired") return { teams: new Map() };

  const notice: NoticeKind =
    kind === "cancelled"
      ? "bookingCancelled"
      : kind === "rescheduled" && !input.wasReserved
        ? "bookingMoved"
        : "bookingNew";
  const teams = new Map<string, NoticeKind>();
  for (const id of previousTeamIds) teams.set(id, "bookingCancelled");
  for (const id of teamIds) {
    const isNew = notice === "bookingMoved" && !previousTeamIds.includes(id);
    teams.set(id, isNew ? "bookingNew" : notice);
  }
  return {
    teams,
    office: notice,
    ...(input.informsCustomer && { customer: notice }),
  };
}

interface Person {
  _id: unknown;
  createdUserAuthId?: string | null;
  montageTeamId?: unknown;
  accessRights?: unknown;
}

/** Never throws, and never tells whoever did it (`byUserId`, Clerk id). */
export async function pushBooking(
  bookingId: string,
  options: BookingMailOptions
): Promise<void> {
  try {
    if (!isValidObjectId(bookingId) || !(await mayPush())) return;
    const [booking, previous] = await Promise.all([
      Booking.findById(bookingId).lean<any>(),
      options.previousId
        ? Booking.findById(options.previousId).lean<any>()
        : null,
    ]);
    if (!booking) return;
    const audiences = bookingAudiences({
      kind: options.kind,
      teamIds: (booking.teamIds ?? []).map(String),
      previousTeamIds: (previous?.teamIds ?? []).map(String),
      wasReserved: !!previous?.reservedUntil,
      exchangedTeam: options.exchangedTeam,
      informsCustomer: options.informCustomer ?? booking.informCustomer ?? true,
    });

    const submit = audiences.customer
      ? await Submit.findById(booking.inquiryId, "members").lean<{
          members?: MemberAccessShape[];
        }>()
      : null;
    const fields = "createdUserAuthId montageTeamId accessRights";
    const [people, office] = await Promise.all([
      User.find(
        {
          $or: [
            { montageTeamId: { $in: Array.from(audiences.teams.keys()) } },
            { _id: { $in: readerIds(submit?.members) } },
          ],
        },
        fields
      ).lean<Person[]>(),
      audiences.office
        ? User.find({ accessRights: { $in: MONTAGE_ADMIN_RIGHTS } }, fields)
            .limit(MAX_OFFICE)
            .lean<Person[]>()
        : [],
    ]);

    const project = `/submits/${booking.inquiryId}/montagekalender`;
    const told = new Set<string>();
    const tell = (
      persons: Person[],
      kind: NoticeKind | undefined,
      page: string
    ) => {
      const ids = persons
        .filter((person) => person.createdUserAuthId !== options.byUserId)
        .map((person) => String(person._id))
        .filter((id) => !told.has(id));
      ids.forEach((id) => told.add(id));
      return kind && ids.length ? sendPush(ids, noticeOf(kind, page)) : null;
    };
    await Promise.all([
      ...Array.from(audiences.teams, ([teamId, kind]) =>
        tell(
          people.filter((person) => String(person.montageTeamId) === teamId),
          kind,
          "/montagekalender"
        )
      ),
      tell(office, audiences.office, project),
      tell(
        // Somebody from the office is on the Anfrage too, a team as well:
        // it is not their appointment.
        people.filter(
          (person) =>
            !person.montageTeamId &&
            !hasAnyRight(person.accessRights, STAFF_RIGHTS)
        ),
        audiences.customer,
        project
      ),
    ]);
  } catch (error) {
    console.error("PUSH_FAILED", (error as Error)?.message);
  }
}
