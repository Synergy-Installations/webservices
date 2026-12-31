import { NextRequest } from "next/server";
import { Types } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import {
  type AccessContext,
  ADMIN_RIGHTS,
  type MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { membersWithRights } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import {
  ACCESS_REQUEST_LIMITS,
  AccessRequestListItem,
  AccessRequestRecipient,
  accessRequestRecipients,
  accessRequestReviewUrl,
  canDecideAccessRequest,
  decidableSubmitsFilter,
} from "@com.synergy/frontend-backend-dashboard/accessRequests";
import { buildAccessRequestMail } from "@com.synergy/frontend-backend-dashboard/accessRequestMail";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { sendDashboardMailEach } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import { linkLocale } from "./_invitations";
import { toObjectId } from "./_memberAccounts";
import { tell } from "@com.synergy/frontend-backend-dashboard/daily/notify";
import { ownText } from "@com.synergy/frontend-backend-dashboard/builder/ownText";

/**
 * Database and mail side of the requests for access to an Anfrage. The
 * rules (input, limits, who decides, who gets the mail) are pure functions
 * in `@com.synergy/frontend-backend-dashboard/accessRequests`.
 */

type SubmitForRequests = {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
  members?: MemberAccessShape[];
};

type PersonName = {
  firstName?: string | null;
  lastName?: string | null;
};

/** "Anna Berger", or "" without a name (never the e-mail address). */
export function personName(person: PersonName | null | undefined): string {
  return personLabel({
    firstName: person?.firstName,
    lastName: person?.lastName,
  });
}

/**
 * People who decide about requests for this Anfrage: full admins of its
 * company and the members with "Rechte zuteilen" (`canManageSubmitMembers`).
 */
async function deciders(
  submit: SubmitForRequests
): Promise<(AccessRequestRecipient & { _id: unknown })[]> {
  const assigners = (submit.members ?? []).filter((member) =>
    (member.rights ?? []).includes("assignRights")
  );
  const clerkIds = assigners
    .map((member) => member.userAuthId)
    .filter((id): id is string => !!id);
  const userIds = assigners
    .map((member) => (member.userUid == null ? "" : String(member.userUid)))
    .filter((id) => Types.ObjectId.isValid(id));
  const admins = await membersWithRights(ADMIN_RIGHTS);
  const who: Record<string, unknown>[] = [
    { _id: { $in: admins.map((admin) => admin.userId) } },
  ];
  if (clerkIds.length) who.push({ createdUserAuthId: { $in: clerkIds } });
  if (userIds.length) who.push({ _id: { $in: userIds.map(toObjectId) } });
  return User.find({ $or: who }, "emailAddress createdUserAuthId")
    .limit(100)
    .lean<(AccessRequestRecipient & { _id: unknown })[]>();
}

/**
 * Mail about a new request to everyone who decides. Never fails the
 * request: the request waits on the dashboard either way. Returns how many
 * mails went out.
 */
export async function notifyDeciders(input: {
  req: NextRequest;
  locale: string | null | undefined;
  submit: SubmitForRequests;
  requesterName: string;
  requesterEmail: string;
  message: string;
}): Promise<number> {
  try {
    const people = await deciders(input.submit);
    const isOne = (person: AccessRequestRecipient) =>
      accessRequestRecipients([person], input.requesterEmail).length > 0;
    const submitId = String(input.submit._id);
    const mailNow = await tell({
      to: people.filter(isOne).map(({ _id }) => String(_id)),
      notices: [
        {
          occasion: "accessRequest",
          text: `${input.requesterName || "Jemand"} möchte Zugang`,
          path: "/dashboard",
          submitId,
          key: `access:${submitId}`,
        },
      ],
    });
    const addresses = accessRequestRecipients(
      people.filter(({ _id }) => mailNow.has(String(_id))),
      input.requesterEmail
    );
    if (!addresses.length) return 0;
    const mail = buildAccessRequestMail(
      {
        projectName: submitHeading(input.submit),
        requesterName: input.requesterName,
        requesterEmail: input.requesterEmail,
        message: input.message,
        reviewUrl: accessRequestReviewUrl({
          origin: await linkOrigin(input.req.nextUrl.origin),
          locale: linkLocale(input.locale),
        }),
      },
      await ownText("accessRequest")
    );
    const { sent } = await sendDashboardMailEach(addresses, mail);
    return sent.length;
  } catch (error) {
    console.error("ACCESS_REQUEST_MAIL_FAILED", error);
    return 0;
  }
}

/**
 * Open requests this user may decide, newest first: all of them for full
 * admins, else those of the Anfragen in which they hand out rights.
 */
export async function listDecidableRequests(
  ctx: AccessContext
): Promise<AccessRequestListItem[]> {
  const filter: Record<string, unknown> = { status: "pending" };
  if (!ctx.isAdmin) {
    const own = await Submit.find(
      decidableSubmitsFilter(ctx, toObjectId),
      "_id"
    )
      .limit(500)
      .lean<{ _id: unknown }[]>();
    if (!own.length) return [];
    filter.submitId = { $in: own.map((submit) => submit._id) };
  }

  const requests = await AccessRequest.find(
    filter,
    "submitId userUid emailAddress message requestedAt"
  )
    .sort({ requestedAt: -1 })
    .limit(ACCESS_REQUEST_LIMITS.listLimit)
    .lean<
      {
        _id: unknown;
        submitId: unknown;
        userUid: unknown;
        emailAddress: string;
        message?: string;
        requestedAt: Date;
      }[]
    >();
  if (!requests.length) return [];

  const unique = (values: unknown[]) =>
    Array.from(new Set(values.map(String))).map(toObjectId);
  const [submits, users] = await Promise.all([
    Submit.find(
      { _id: { $in: unique(requests.map((request) => request.submitId)) } },
      `${SUBMIT_HEADING_FIELDS} members`
    ).lean<SubmitForRequests[]>(),
    User.find(
      { _id: { $in: unique(requests.map((request) => request.userUid)) } },
      "firstName lastName"
    ).lean<(PersonName & { _id: unknown })[]>(),
  ]);
  const submitById = new Map(
    submits.map((submit) => [String(submit._id), submit])
  );
  const userById = new Map(users.map((user) => [String(user._id), user]));

  return requests.flatMap((request) => {
    const submit = submitById.get(String(request.submitId));
    // Requests of deleted Anfragen, or of Anfragen the user no longer
    // manages, are left out.
    if (!submit || !canDecideAccessRequest(ctx, submit)) return [];
    return [
      {
        _id: String(request._id),
        submitId: String(request.submitId),
        projectName: submitHeading(submit),
        requester: {
          name: personName(userById.get(String(request.userUid))),
          emailAddress: request.emailAddress,
        },
        message: request.message ?? "",
        requestedAt: new Date(request.requestedAt).toISOString(),
      },
    ];
  });
}

/** MongoDB's answer when a unique index refuses a second document. */
export function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 11000;
}
