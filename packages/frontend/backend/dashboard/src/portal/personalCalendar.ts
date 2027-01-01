/**
 * The calendar of one person: a secret address a calendar program asks, with
 * every appointment the person takes part in, whichever company it is at.
 * Server only.
 *
 * The secret is all a calendar program sends. It says who it is; where that
 * person takes part is looked up anew each time, so whoever is out of a
 * project does not find it here either.
 */
import { Types } from "mongoose";
import type { MemberAccessShape } from "../auth/access";
import { emailAddressRegex } from "../auth/invitations";
import Booking from "../db/models/booking";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { openCompanyIds } from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { companyIdentity } from "../platform/companyIdentity";
import { membershipsOf } from "../platform/companyMembers";
import { isFeatureOn } from "../platform/featureStore";
import { OPERATOR_ID } from "../platform/tenant";
import { activeBookings } from "../scheduling/bookingState";
import { addDays, todayKey } from "../scheduling/dates";
import { bookingEvents, newIcsToken } from "../scheduling/externalCalendar";
import { buildIcs, type IcsExportEvent } from "../scheduling/ics";
import { withSizes } from "../services/serviceStore";

const DAYS_BACK = 60;
const MAX_PROJECTS = 5_000;

const FIELDS =
  "createdUserAuthId emailAddress verifications accessRights montageTeamId roleId";

/** The secret of a person; null as long as they have no link. */
export async function calendarToken(dbUserId: string): Promise<string | null> {
  await dbConnect();
  const user = await User.findById(dbUserId, "+calendarToken").lean<{
    calendarToken?: string | null;
  }>();
  return user?.calendarToken ?? null;
}

/** A new one makes the old link useless; null takes it away. */
export async function setCalendarToken(
  dbUserId: string,
  isWanted: boolean
): Promise<string | null> {
  await dbConnect();
  const token = isWanted ? newIcsToken() : null;
  await User.updateOne(
    { _id: dbUserId },
    token
      ? { $set: { calendarToken: token } }
      : { $unset: { calendarToken: 1 } }
  );
  return token;
}

interface Person {
  _id: unknown;
  createdUserAuthId?: string | null;
  emailAddress?: string;
  verifications?: { emailAddress?: boolean };
}

/** Takes part with the right to read, by either id. */
const asMember = ({ _id, createdUserAuthId }: Person) => [
  {
    members: {
      $elemMatch: {
        userUid: { $in: [String(_id), new Types.ObjectId(String(_id))] },
        rights: "read",
      },
    },
  },
  // Never for a missing id: that would find everybody without one.
  ...(createdUserAuthId
    ? [
        {
          members: {
            $elemMatch: { userAuthId: createdUserAuthId, rights: "read" },
          },
        },
      ]
    : []),
];

export async function buildPersonalFeed(
  token: string,
  dashboardBaseUrl: string
): Promise<string | null> {
  if (!token || token.length < 20) return null;
  await dbConnect();
  const user = await User.findOne(
    { calendarToken: token },
    FIELDS
  ).lean<Person>();
  if (!user) return null;
  const [memberships, open] = await Promise.all([
    membershipsOf(user),
    openCompanyIds(),
  ]);
  const projects = await acrossCompanies("calendarFeed", () =>
    Submit.find(
      {
        $or: [
          ...asMember(user),
          ...(user.verifications?.emailAddress && user.emailAddress
            ? [{ emailAddress: emailAddressRegex(user.emailAddress) }]
            : []),
        ],
      },
      "tenantId"
    )
      .sort({ createdAt: -1 })
      .limit(MAX_PROJECTS)
      .lean<{ _id: unknown; tenantId?: string }[]>()
  );
  const inCompany = new Map<string, unknown[]>();
  for (const { _id, tenantId } of projects) {
    const id = tenantId ?? OPERATOR_ID;
    inCompany.set(id, [...(inCompany.get(id) ?? []), _id]);
  }
  const teamAt = new Map(
    memberships.map(({ companyId, montageTeamId }) => [
      companyId,
      montageTeamId,
    ])
  );
  const events: IcsExportEvent[] = [];
  for (const companyId of open) {
    const submitIds = inCompany.get(companyId) ?? [];
    const teamId = teamAt.get(companyId);
    if (!submitIds.length && !teamId) continue;
    events.push(
      ...(await runAsCompany(companyId, () =>
        eventsHere({
          user,
          submitIds,
          teamId: teamId ?? null,
          isMember: teamAt.has(companyId),
          dashboardBaseUrl,
        })
      ))
    );
  }
  return buildIcs("Meine Termine", events);
}

/** Appointments and own steps with a day, in the company of the frame. */
async function eventsHere({
  user,
  submitIds,
  teamId,
  isMember,
  dashboardBaseUrl,
}: {
  user: Person;
  submitIds: unknown[];
  teamId: string | null;
  isMember: boolean;
  dashboardBaseUrl: string;
}): Promise<IcsExportEvent[]> {
  if (!(await isFeatureOn("personalCalendar"))) return [];
  const since = addDays(todayKey(), -DAYS_BACK);
  const [bookings, steps, { name }] = await Promise.all([
    Booking.find({
      $and: [
        activeBookings(),
        {
          $or: [
            ...(teamId ? [{ teamIds: new Types.ObjectId(teamId) }] : []),
            ...(submitIds.length ? [{ inquiryId: { $in: submitIds } }] : []),
          ],
        },
      ],
      endDate: { $gte: since },
    })
      .sort({ startDate: 1 })
      .lean<any[]>(),
    submitIds.length && (await isFeatureOn("stepTasks"))
      ? Step.find(
          {
            submitId: { $in: submitIds },
            assigneeId: user._id,
            dueDate: { $gte: since },
            $or: asMember(user),
          },
          "title submitId dueDate members"
        ).lean<
          {
            _id: unknown;
            title?: string;
            submitId: unknown;
            dueDate: string;
            members?: MemberAccessShape[];
          }[]
        >()
      : [],
    companyIdentity(),
  ]);
  return [
    ...bookingEvents(
      // Only members read what it is about.
      isMember ? await withSizes(bookings) : bookings,
      dashboardBaseUrl
    ).map((event) =>
      isMember
        ? event
        : {
            ...event,
            // Guests and customers: which company comes, not whom it has
            // as a customer and how to reach them.
            summary: `Montage: ${name}`,
            description: undefined,
          }
    ),
    ...steps.map((step) => ({
      uid: `step-${step._id}@synergie.cc`,
      startKey: step.dueDate,
      endKey: step.dueDate,
      summary: `Fällig: ${step.title?.trim() || "Schritt"}`,
      url: `${dashboardBaseUrl}/dashboard/submits/${step.submitId}/steps/${step._id}`,
    })),
  ];
}
