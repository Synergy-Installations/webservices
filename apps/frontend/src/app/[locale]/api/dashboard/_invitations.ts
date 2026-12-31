import { NextRequest } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  checkInvitationLimits,
  companyInvitationLinks,
  emailAddressRegex,
  INVITATION_LIMITS,
  InvitationKind,
  InvitationLimitResult,
  invitationLinks,
  personLabel,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  buildCompanyInvitationMail,
  buildInvitationMail,
} from "@com.synergy/frontend-backend-dashboard/invitationMail";
import {
  type RunWithin,
  timeLimit,
  withoutLimit,
} from "@com.synergy/frontend-backend-dashboard/platform/timeLimit";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import locales, {
  defaultLocale,
} from "@com.synergy/frontend-shared-internationalization/variables";
import {
  companyIdentity,
  linkOrigin,
} from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { loadDbUser } from "./_auth";
import { toObjectId } from "./_memberAccounts";
import { ownText } from "@com.synergy/frontend-backend-dashboard/builder/ownText";

/**
 * Database and mail side of inviting people into an Anfrage. The rules
 * (input, limits, member lists, links) are pure functions in
 * `@com.synergy/frontend-backend-dashboard/invitations`.
 *
 * Why Clerk invitations: a sign-up through a Clerk invitation link confirms
 * the e-mail address on the way (the link carries a ticket for exactly that
 * address), so the person does not have to type a code, and their account
 * takes the pre-created user over at once. If Clerk cannot create one, the
 * mail falls back to the normal sign-up page, which asks for a code.
 */

export interface InviteeUser {
  _id: unknown;
  emailAddress?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  createdUserAuthId?: string | null;
}

const USER_FIELDS = "firstName lastName emailAddress createdUserAuthId";

/**
 * How long saving a new Anfrage waits for Clerk, in all. Without an answer it
 * goes on: the customer is linked when they log in for the first time.
 */
export const clerkTimeLimit = (): RunWithin => timeLimit(3_000);

/** Locale for the links: the inviter's, else the default one. */
export function linkLocale(locale: string | null | undefined): string {
  return locale && locales.includes(locale) ? locale : defaultLocale;
}

/** May another mail go to this address in this Anfrage right now? */
export async function checkLimitsFor(
  submitId: string,
  emailAddress: string,
  now: Date
): Promise<InvitationLimitResult> {
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const addressWindow = new Date(
    now.getTime() - INVITATION_LIMITS.sameAddressMinutes * 60 * 1000
  );
  const [bySubmit, byAddress] = await Promise.all([
    Invitation.find(
      { submitId: toObjectId(submitId), lastSentAt: { $gte: hourAgo } },
      "sends"
    ).lean<{ sends?: Date[] }[]>(),
    Invitation.find(
      { emailAddress, lastSentAt: { $gte: addressWindow } },
      "sends"
    ).lean<{ sends?: Date[] }[]>(),
  ]);
  return checkInvitationLimits({
    now,
    submitSends: bySubmit.flatMap((invitation) => invitation.sends ?? []),
    addressSends: byAddress.flatMap((invitation) => invitation.sends ?? []),
  });
}

/**
 * The account behind this e-mail address, if one has it as a confirmed
 * address. Asks Clerk; if Clerk cannot be reached, the users in MongoDB with
 * a login and a confirmed address.
 */
async function findAccountId(
  emailAddress: string,
  within: RunWithin
): Promise<string | null> {
  try {
    const { data } = await within(async () => {
      const client = await clerkClient();
      return client.users.getUserList({
        emailAddress: [emailAddress],
        limit: 10,
      });
    });
    const account = data.find((user) =>
      user.emailAddresses.some(
        (address) =>
          address.emailAddress.toLowerCase() === emailAddress &&
          address.verification?.status === "verified"
      )
    );
    return account?.id ?? null;
  } catch (error) {
    console.error("INVITATION_ACCOUNT_LOOKUP_FAILED", error);
    const user = await User.findOne(
      {
        emailAddress: emailAddressRegex(emailAddress),
        createdUserAuthId: { $nin: [null, ""] },
        "verifications.emailAddress": true,
      },
      "createdUserAuthId"
    )
      .sort({ createdAt: -1 })
      .lean<{ createdUserAuthId?: string | null }>();
    return user?.createdUserAuthId ?? null;
  }
}

/**
 * Who gets the invitation: the user of an existing account (with its Clerk
 * id), else the newest user created for this address without an account
 * (the one an account takes over at sign-up), else a new one — created like
 * the funnel does it, without a login. `within` limits the wait for Clerk.
 */
export async function resolveInvitee(
  input: {
    emailAddress: string;
    firstName: string | null;
    lastName: string | null;
    phoneNumber?: string | null;
  },
  within: RunWithin = withoutLimit
): Promise<{ user: InviteeUser; userAuthId: string | null }> {
  const accountId = await findAccountId(input.emailAddress, within);
  if (accountId) {
    const known = await User.findOne(
      { createdUserAuthId: accountId },
      USER_FIELDS
    ).lean<InviteeUser>();
    if (known) return { user: known, userAuthId: accountId };
    // Creates the Mongo user of the account; asks Clerk again.
    const { _id } = await within(() => loadDbUser(accountId));
    const user = await User.findById(_id, USER_FIELDS).lean<InviteeUser>();
    if (user) return { user, userAuthId: accountId };
  }

  const existing = await User.findOne(
    {
      emailAddress: emailAddressRegex(input.emailAddress),
      createdUserAuthId: null,
    },
    USER_FIELDS
  )
    .sort({ createdAt: -1 })
    .lean<InviteeUser>();
  if (existing) return { user: existing, userAuthId: null };

  const created = await User.create({
    status: "missing_requirements",
    emailAddress: input.emailAddress,
    firstName: input.firstName,
    lastName: input.lastName,
    ...(input.phoneNumber ? { phoneNumber: input.phoneNumber } : {}),
  });
  return {
    user: {
      _id: created._id,
      emailAddress: created.emailAddress,
      firstName: created.firstName,
      lastName: created.lastName,
      createdUserAuthId: null,
    },
    userAuthId: null,
  };
}

/**
 * A new Clerk invitation for the sign-up link; the previous one of this
 * person in this Anfrage is revoked, so only the newest link works. Null if
 * Clerk cannot create one (the mail then links to the sign-up page).
 */
async function createClerkInvitation(
  emailAddress: string,
  redirectUrl: string,
  previousId: string | null | undefined,
  within: RunWithin
): Promise<{ id: string; url: string | null } | null> {
  try {
    const invitation = await within(async () => {
      const client = await clerkClient();
      return client.invitations.createInvitation({
        emailAddress,
        redirectUrl,
        notify: false,
        ignoreExisting: true,
      });
    });
    if (previousId) await revokeClerkInvitation(previousId);
    return { id: invitation.id, url: invitation.url ?? null };
  } catch (error) {
    console.error("CLERK_INVITATION_FAILED", error);
    return null;
  }
}

/** Best effort: an invitation that is already used or gone is fine. */
export async function revokeClerkInvitation(
  invitationId: string
): Promise<void> {
  try {
    const client = await clerkClient();
    await client.invitations.revokeInvitation(invitationId);
  } catch {
    // Already accepted, revoked or expired.
  }
}

/**
 * Send the mail and record it: "invite" links to the sign-up (through a
 * Clerk invitation), "added" to the project. The send only counts towards
 * the limits if the mail went out.
 */
export async function sendInvitation(input: {
  req: NextRequest;
  locale: string | null | undefined;
  ctx: Pick<AccessContext, "userId" | "dbUserId">;
  submit: { _id: unknown; title?: string | null; data?: unknown };
  user: InviteeUser;
  emailAddress: string;
  kind: InvitationKind;
  rights: string[];
  now: Date;
  /** Limits the wait for Clerk; the link then leads to the sign-up page. */
  within?: RunWithin;
}): Promise<{ mailSent: boolean }> {
  const submitId = String(input.submit._id);
  const userUid = String(input.user._id);
  const links = invitationLinks({
    origin: await linkOrigin(input.req.nextUrl.origin),
    locale: linkLocale(input.locale),
    submitId,
  });

  const previous = await Invitation.findOne(
    { submitId: toObjectId(submitId), userUid: toObjectId(userUid) },
    "clerkInvitationId"
  ).lean<{ clerkInvitationId?: string | null }>();

  const clerkInvitation =
    input.kind === "invite"
      ? await createClerkInvitation(
          input.emailAddress,
          links.signUpUrl,
          previous?.clerkInvitationId,
          input.within ?? withoutLimit
        )
      : null;
  const actionUrl =
    input.kind === "invite"
      ? (clerkInvitation?.url ?? links.signUpUrl)
      : links.projectUrl;

  const inviter = await User.findById(
    input.ctx.dbUserId,
    "firstName lastName emailAddress"
  ).lean<InviteeUser>();

  const mail = buildInvitationMail(
    {
      kind: input.kind,
      projectName: submitHeading(input.submit),
      inviterName: personLabel(inviter),
      inviteeName: inviteeName(input.user),
      rights: input.rights,
      actionUrl,
      projectUrl: links.projectUrl,
      companyName: (await companyIdentity()).shortName,
    },
    await ownText(input.kind === "invite" ? "invitation" : "added")
  );

  let mailSent = false;
  try {
    await sendDashboardMail(input.emailAddress, mail);
    mailSent = true;
  } catch (error) {
    console.error("INVITATION_MAIL_FAILED", error);
  }

  await Invitation.findOneAndUpdate(
    { submitId: toObjectId(submitId), userUid: toObjectId(userUid) },
    {
      $set: {
        emailAddress: input.emailAddress,
        kind: input.kind,
        status: input.kind === "invite" ? "pending" : "accepted",
        rights: input.rights,
        invitedBy: { userId: input.ctx.userId, dbUserId: input.ctx.dbUserId },
        clerkInvitationId:
          clerkInvitation?.id ?? previous?.clerkInvitationId ?? null,
        ...(mailSent ? { lastSentAt: input.now } : {}),
      },
      ...(mailSent
        ? {
            $push: {
              sends: {
                $each: [input.now],
                $slice: -INVITATION_LIMITS.keptSends,
              },
            },
          }
        : {}),
    },
    { upsert: true, setDefaultsOnInsert: true }
  );

  return { mailSent };
}

/**
 * Mail to the first admin of a company, from the operator, or to somebody
 * the company invites itself. Without an account it links to the sign-up
 * through a Clerk invitation, as above. Not recorded: the person is a member
 * already, whether the mail arrives or not.
 */
export async function sendCompanyInvitation(input: {
  req: NextRequest;
  locale: string | null | undefined;
  ctx: Pick<AccessContext, "dbUserId">;
  /** "colleague": from the company, else its first admin. */
  as?: "firstAdmin" | "colleague";
  companyName: string;
  /** Where the dashboard of the company is, if not that of the frame. */
  origin?: string;
  user: InviteeUser;
  emailAddress: string;
  hasAccount: boolean;
}): Promise<{ mailSent: boolean }> {
  const links = companyInvitationLinks({
    origin: input.origin ?? (await linkOrigin(input.req.nextUrl.origin)),
    locale: linkLocale(input.locale),
  });
  const clerkInvitation = input.hasAccount
    ? null
    : await createClerkInvitation(
        input.emailAddress,
        links.signUpUrl,
        null,
        withoutLimit
      );
  try {
    const inviter = await User.findById(
      input.ctx.dbUserId,
      "firstName lastName emailAddress"
    ).lean<InviteeUser>();
    await sendDashboardMail(
      input.emailAddress,
      buildCompanyInvitationMail({
        as: input.as ?? "firstAdmin",
        companyName: input.companyName,
        inviterName: personLabel(inviter),
        inviteeName: inviteeName(input.user),
        hasAccount: input.hasAccount,
        actionUrl: input.hasAccount
          ? links.dashboardUrl
          : (clerkInvitation?.url ?? links.signUpUrl),
        dashboardUrl: links.dashboardUrl,
      })
    );
    return { mailSent: true };
  } catch (error) {
    console.error("COMPANY_INVITATION_MAIL_FAILED", error);
    return { mailSent: false };
  }
}

const inviteeName = (user: InviteeUser): string =>
  [user.firstName, user.lastName].filter((part) => part?.trim()).join(" ");
