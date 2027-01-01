/** Whom a request is about, as people with an account. Server only. */
import { toObjectIdString } from "../auth/submitInput";
import Booking from "../db/models/booking";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { membersById, membersOfTeams } from "../platform/companyMembers";
import { workingGuests } from "../portal/assignmentStore";
import { findCustomerId } from "../portal/customerAccount";
import { customerCompanyOf } from "../portal/customerCompany";
import { activeBookings } from "../scheduling/bookingState";
import type { StoredRequest } from "./request";

interface Project {
  emailAddress?: string | null;
  members?: { userUid?: unknown; rights?: string[] }[];
}

export const loadProject = (submitId: string): Promise<Project | null> =>
  Submit.findById(submitId, "emailAddress members").lean<Project>();

const each = (ids: readonly (string | null | undefined)[]): string[] =>
  Array.from(new Set(ids.filter((id): id is string => !!id)));

/** The customer, and the people of their company if it is one. */
export async function customerIdsOf(
  submitId: string,
  emailAddress: string | null | undefined
): Promise<string[]> {
  const [customer, link] = await Promise.all([
    findCustomerId(emailAddress),
    customerCompanyOf(submitId),
  ]);
  return each([
    customer,
    ...(link?.people ?? []).map(({ userId }) => String(userId)),
  ]);
}

/**
 * The Monteure of a project: of the teams that are booked, those who were
 * let in, and the people of a Subfirma. Only who may open the project.
 */
async function crewOf(submitId: string, project: Project): Promise<string[]> {
  const invited = (project.members ?? []).flatMap(({ userUid, rights }) =>
    rights?.includes("read") ? (toObjectIdString(userUid) ?? []) : []
  );
  const [booking, members, guests] = await Promise.all([
    Booking.findOne(
      { inquiryId: submitId, ...activeBookings() },
      "teamIds"
    ).lean<{ teamIds?: unknown[] }>(),
    membersById(invited),
    workingGuests(submitId),
  ]);
  const booked = await membersOfTeams(booking?.teamIds ?? []);
  const readers = new Set(invited);
  return each([
    ...booked.map(({ userId }) => userId).filter((id) => readers.has(id)),
    ...invited.filter((id) => members.get(id)?.montageTeamId || guests.has(id)),
  ]);
}

export interface Asked {
  /** Mongo `User._id` of everybody with a login. */
  userIds: string[];
  /** The customer has none yet: then only the mail of the project. */
  emailAddress: string | null;
}

export async function askedPeople(
  request: Pick<StoredRequest, "submitId" | "to" | "toUserId">,
  project: Project
): Promise<Asked> {
  const { submitId, to, toUserId } = request;
  const ids =
    to === "person"
      ? each([toUserId])
      : to === "crew"
        ? await crewOf(submitId, project)
        : await customerIdsOf(submitId, project.emailAddress);
  const users = await User.find(
    { _id: { $in: ids }, createdUserAuthId: { $nin: [null, ""] } },
    "_id"
  ).lean<{ _id: unknown }[]>();
  const userIds = users.map(({ _id }) => String(_id));
  return {
    userIds,
    emailAddress:
      to === "customer" && !userIds.length
        ? project.emailAddress?.trim() || null
        : null,
  };
}
