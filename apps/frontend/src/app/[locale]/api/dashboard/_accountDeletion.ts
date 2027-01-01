import { clerkClient } from "@clerk/nextjs/server";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import AppDevice from "@com.synergy/frontend-backend-dashboard/models/appDevice";
import AssistantChat from "@com.synergy/frontend-backend-dashboard/models/assistantChat";
import AssistantPastChat from "@com.synergy/frontend-backend-dashboard/models/assistantPastChat";
import AssistantUpload from "@com.synergy/frontend-backend-dashboard/models/assistantUpload";
import CompanyMember from "@com.synergy/frontend-backend-dashboard/models/companyMember";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/models/montageTeamApplication";
import Notice from "@com.synergy/frontend-backend-dashboard/models/notice";
import PersonalSetup from "@com.synergy/frontend-backend-dashboard/models/personalSetup";
import { findCompanyDetails } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  acrossCompanies,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  hasOtherAdmin,
  membershipsOf,
  removeMember,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { OPERATOR_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import type {
  AccountCompany,
  AccountPage,
} from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import { leaveJobs } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { recordChanges } from "./_audit";
import { leaveProjects, toObjectId } from "./_memberAccounts";

/**
 * An account goes for good: because the person wants it (personal/account),
 * or because it was deleted at Clerk (users/webhooks). What they wrote for a
 * company stays there, without their name.
 */

interface StoredUser {
  _id: unknown;
  createdUserAuthId?: string | null;
  emailAddress?: string;
  accessRights?: unknown;
  montageTeamId?: unknown;
  roleId?: unknown;
}

const takesPart = (user: StoredUser) => ({
  members: {
    $elemMatch: {
      $or: [
        { userUid: { $in: [String(user._id), toObjectId(String(user._id))] } },
        ...(user.createdUserAuthId
          ? [{ userAuthId: user.createdUserAuthId }]
          : []),
      ],
    },
  },
});

/** What the person is told before they decide. */
export async function accountPage(user: StoredUser): Promise<AccountPage> {
  const userId = String(user._id);
  const [memberships, projects] = await Promise.all([
    membershipsOf(user),
    acrossCompanies("ownProjects", () =>
      Submit.countDocuments(takesPart(user))
    ),
  ]);
  const companies = await Promise.all(
    memberships.map(
      async ({ companyId, accessRights }): Promise<AccountCompany> => {
        const company = await findCompanyDetails(companyId);
        return {
          id: companyId,
          name: company?.name ?? "",
          isLastAdmin:
            accessRights.includes("all:*") &&
            !(await runAsCompany(companyId, () => hasOtherAdmin(userId))),
          isClosing: !!company?.deleteFrom || !!company?.deletedAt,
        };
      }
    )
  );
  return { emailAddress: user.emailAddress ?? "", companies, projects };
}

/** At Clerk; gone already is fine. From then on nobody can sign in with it. */
export async function deleteAtClerk(clerkUserId: string): Promise<void> {
  const client = await clerkClient();
  try {
    await client.users.deleteUser(clerkUserId);
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status !== 404) throw error;
  }
}

/**
 * Takes the person out of every company and project, then forgets them. Can
 * be repeated: the person themselves goes last. False if there is nobody
 * (any more).
 */
export async function forgetAccount(clerkUserId: string): Promise<boolean> {
  await dbConnect();
  const user = await User.findOne({
    createdUserAuthId: clerkUserId,
  }).lean<StoredUser>();
  if (!user) return false;
  const userId = String(user._id);
  const actor = { userId: clerkUserId, dbUserId: userId };
  const members = (await membershipsOf(user)).map(({ companyId }) => companyId);
  const named = await acrossCompanies("accountDeleted", () =>
    Submit.distinct("tenantId", takesPart(user))
  );
  // Old projects without a company are the operator's.
  const companies = new Set([
    OPERATOR_ID,
    ...members,
    ...named.filter(Boolean).map(String),
  ]);
  for (const companyId of Array.from(companies)) {
    await runAsCompany(companyId, async () => {
      if (members.includes(companyId)) {
        await removeMember(userId);
        await recordChanges(
          actor,
          { entityType: "user", entityId: userId },
          "delete",
          "value",
          [{ key: "Konto", before: null, after: "Gelöscht" }]
        );
        await leaveJobs(userId, actor);
      }
      await leaveProjects({ userUid: userId, userAuthId: clerkUserId }, actor);
    });
  }
  const _id = toObjectId(userId);
  await acrossCompanies("accountDeleted", () =>
    Promise.all([
      CompanyMember.deleteMany({ userId: _id }),
      PersonalSetup.deleteMany({ userId: _id }),
      Notice.deleteMany({ userId: _id }),
      MessageRead.deleteMany({ dbUserId: _id }),
      // With their name and address in them.
      AccessRequest.deleteMany({ userUid: _id }),
      Invitation.deleteMany({ userUid: _id }),
      MontageTeamApplication.deleteMany({ userId: clerkUserId }),
      AssistantChat.deleteMany({ ownerId: _id }),
      // Also what a company could still read after they had left it.
      AssistantPastChat.deleteMany({ ownerId: _id }),
      AssistantUpload.deleteMany({ ownerId: _id }),
    ])
  );
  await AppDevice.deleteMany({ dbUserId: _id });
  await User.deleteOne({ _id });
  return true;
}
