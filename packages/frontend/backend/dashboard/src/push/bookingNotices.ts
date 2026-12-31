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
import { tellPhones } from "../daily/notify";
import {
  membersById,
  membersOfTeams,
  membersWithRights,
} from "../platform/companyMembers";
import type { PhoneText } from "./notice";
import { mayPush } from "./sendPush";

/** At most so many people from the office. */
const MAX_OFFICE = 20;

export interface BookingAudiences {
  /** By id of the Montageteam. */
  teams: Map<string, PhoneText>;
  office?: PhoneText;
  customer?: PhoneText;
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

  const notice: PhoneText =
    kind === "cancelled"
      ? "bookingCancelled"
      : kind === "rescheduled" && !input.wasReserved
        ? "bookingMoved"
        : "bookingNew";
  const teams = new Map<string, PhoneText>();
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

/** Never throws, and never tells whoever did it (`byUserId`, Clerk id). */
export async function pushBooking(
  bookingId: string,
  options: BookingMailOptions
): Promise<void> {
  try {
    if (!isValidObjectId(bookingId) || !(await mayPush())) return;
    const [booking, previous, doer] = await Promise.all([
      Booking.findById(bookingId).lean<any>(),
      options.previousId
        ? Booking.findById(options.previousId).lean<any>()
        : null,
      options.byUserId
        ? User.findOne({ createdUserAuthId: options.byUserId }, "_id").lean<{
            _id: unknown;
          }>()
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

    const [crew, office, submit] = await Promise.all([
      membersOfTeams(Array.from(audiences.teams.keys())),
      audiences.office ? membersWithRights(MONTAGE_ADMIN_RIGHTS) : [],
      audiences.customer
        ? Submit.findById(booking.inquiryId, "members").lean<{
            members?: MemberAccessShape[];
          }>()
        : null,
    ]);
    const readers = readerIds(submit?.members);
    const here = await membersById(readers);

    const submitId = String(booking.inquiryId);
    const project = `/dashboard/submits/${submitId}/montagekalender`;
    const told = new Set([String(doer?._id)]);
    const tell = (
      people: readonly string[],
      phone: PhoneText | undefined,
      path: string
    ) => {
      const to = people.filter((id) => !told.has(id));
      to.forEach((id) => told.add(id));
      if (!phone || !to.length) return null;
      return tellPhones({
        to,
        notices: [
          {
            occasion: "booking",
            phone,
            text: "Montagetermin",
            path,
            submitId,
            key: `booking:${submitId}`,
          },
        ],
      });
    };
    await Promise.all([
      ...Array.from(audiences.teams, ([teamId, kind]) =>
        tell(
          crew
            .filter((person) => person.montageTeamId === teamId)
            .map(({ userId }) => userId),
          kind,
          "/dashboard/montagekalender"
        )
      ),
      tell(
        office.slice(0, MAX_OFFICE).map(({ userId }) => userId),
        audiences.office,
        project
      ),
      tell(
        // Somebody from the office is on the Anfrage too, a team as well:
        // it is not their appointment.
        readers.filter((id) => {
          const member = here.get(id);
          return (
            !member?.montageTeamId &&
            !hasAnyRight(member?.accessRights, STAFF_RIGHTS)
          );
        }),
        audiences.customer,
        project
      ),
    ]);
  } catch (error) {
    console.error("PUSH_FAILED", (error as Error)?.message);
  }
}
