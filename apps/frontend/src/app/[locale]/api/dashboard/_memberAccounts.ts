import { Types } from "mongoose";
import {
  leaveCompanyDaily,
  leaveProjectDaily,
} from "@com.synergy/frontend-backend-dashboard/daily/leaving";
import type { Model } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import {
  emailAddressRegex,
  memberLinkUpdate,
  normalizeEmailAddress,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  type AccessContext,
  mayBeAssignee,
  type MemberAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  removedMembers,
  withoutMembers,
} from "@com.synergy/frontend-backend-dashboard/participants";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";
import CompanyMember from "@com.synergy/frontend-backend-dashboard/models/companyMember";
import { acrossCompanies } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { membersById } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { setWithAudit } from "./_audit";

/** Mongo user ids may be stored as string or ObjectId in member lists. */
export function toObjectId(id: string): unknown {
  return Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : id;
}

/**
 * An account just took over a user that was created before it existed (by
 * an invitation or the funnel). Member entries of that user, and of other
 * users created for the same (verified) e-mail address that no account has
 * taken over, get the Clerk id, so every check finds the member by either
 * id. Their open invitations count as accepted. What they belong to in any
 * company goes over to the account.
 *
 * Never fails the sign-in: errors only go to the server log.
 */
export async function linkMemberEntries(
  dbUserId: string,
  clerkUserId: string,
  verifiedEmailAddress?: string | null
): Promise<void> {
  try {
    const ids = new Set<string>([dbUserId]);
    if (verifiedEmailAddress) {
      const others = await User.find(
        {
          emailAddress: emailAddressRegex(verifiedEmailAddress.trim()),
          createdUserAuthId: null,
        },
        "_id"
      ).lean<{ _id: unknown }[]>();
      for (const other of others) ids.add(String(other._id));
    }
    const { filter, update, options } = memberLinkUpdate(
      Array.from(ids),
      clerkUserId,
      toObjectId
    );
    // The address is confirmed, whichever company wrote to it.
    await acrossCompanies("accountLink", async () => {
      await Promise.all(
        [Submit, Step, Chat, Vault].map((model) =>
          model.updateMany(filter, update, options)
        )
      );
      await Invitation.updateMany(
        {
          userUid: { $in: Array.from(ids).map(toObjectId) },
          status: "pending",
        },
        { $set: { status: "accepted" } }
      );
      ids.delete(dbUserId);
      await moveMemberships(Array.from(ids), dbUserId);
    });
  } catch (error) {
    console.error("LINK_MEMBER_ENTRIES_FAILED", dbUserId, error);
  }
}

/** Memberships of users that turned out to be the same person. */
async function moveMemberships(from: string[], to: string): Promise<void> {
  if (!from.length) return;
  const members = await CompanyMember.find(
    { userId: { $in: from }, active: true },
    "_id"
  ).lean<{ _id: unknown }[]>();
  for (const member of members) {
    try {
      await CompanyMember.updateOne(
        { _id: member._id },
        { $set: { userId: to } }
      );
    } catch (error) {
      // Already a member of this company with the account.
      if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    }
  }
}

/**
 * The customer's user: an account with this e-mail address, else the user
 * the form created for it (the newest). Null without address or user.
 */
export async function findCustomerId(
  emailAddress: string | null | undefined
): Promise<string | null> {
  const address = normalizeEmailAddress(emailAddress ?? "");
  if (!address) return null;
  const users = await User.find(
    { emailAddress: emailAddressRegex(address) },
    "_id createdUserAuthId"
  )
    .sort({ _id: -1 })
    .limit(10)
    .lean<{ _id: unknown; createdUserAuthId?: string | null }[]>();
  const user = users.find((entry) => !!entry.createdUserAuthId) ?? users[0];
  return user ? String(user._id) : null;
}

/**
 * Who is taken off an Anfrage also leaves its steps, chats and vaults.
 * Otherwise the person could still open them and kept getting their mails.
 * Call this before the Anfrage itself is saved: if something fails halfway,
 * the person is still a member and can be removed again.
 */
export async function leaveSubmitContent(
  submitId: string,
  submit: { emailAddress?: string | null; members?: MemberAccessShape[] },
  nextMembers: MemberAccessShape[],
  actor: Pick<AccessContext, "userId" | "dbUserId">
): Promise<void> {
  if (!removedMembers(submit.members, nextMembers).length) return;
  const people = removedMembers(
    submit.members,
    nextMembers,
    await findCustomerId(submit.emailAddress)
  );
  if (!people.length) return;
  const parts = [
    { entityType: "step", model: Step },
    { entityType: "chat", model: Chat },
    { entityType: "vault", model: Vault },
  ] as const;
  for (const { entityType, model } of parts) {
    const contents = await (model as Model<any>)
      .find({ submitId }, "members")
      .lean<{ _id: unknown; members?: MemberAccessShape[] }[]>();
    for (const content of contents) {
      const members = withoutMembers(content.members, people);
      if (!members) continue;
      const entityId = String(content._id);
      await setWithAudit(model, { _id: entityId }, { members }, actor, {
        entityType,
        entityId,
        submitId,
      });
    }
  }
  await dropLostAssignees(submitId, submit.emailAddress);
  await leaveProjectDaily(
    people.flatMap(({ userUid }) => toObjectIdString(userUid) ?? []),
    submitId
  );
}

/**
 * Somebody who was taken out of the company of the frame also leaves every
 * project in it, with its steps, conversations and folders; open invitations
 * end. Call it after their rights are gone. A person who is the customer of
 * a project stays that. How many projects it was.
 */
export async function leaveProjects(
  person: { userUid: string; userAuthId?: string },
  actor: Pick<AccessContext, "userId" | "dbUserId">
): Promise<number> {
  const isIn = {
    members: {
      $elemMatch: {
        $or: [
          { userUid: { $in: [person.userUid, toObjectId(person.userUid)] } },
          ...(person.userAuthId ? [{ userAuthId: person.userAuthId }] : []),
        ],
      },
    },
  };
  const parts = [
    { entityType: "step", model: Step },
    { entityType: "chat", model: Chat },
    { entityType: "vault", model: Vault },
    // Last: as long as something is left, the project still shows the person.
    { entityType: "submit", model: Submit },
  ] as const;
  let projects = 0;
  for (const { entityType, model } of parts) {
    const contents = await (model as Model<any>)
      .find(isIn, "members submitId")
      .lean<
        { _id: unknown; submitId?: unknown; members?: MemberAccessShape[] }[]
      >();
    for (const content of contents) {
      const members = withoutMembers(content.members, [person]);
      if (!members) continue;
      const entityId = String(content._id);
      await setWithAudit(model, { _id: entityId }, { members }, actor, {
        entityType,
        entityId,
        submitId:
          entityType === "submit" ? entityId : String(content.submitId ?? ""),
      });
      if (entityType === "submit") projects++;
    }
  }
  const userUid = toObjectId(person.userUid);
  await Step.updateMany(
    { assigneeId: userUid },
    { $set: { assigneeId: null } }
  );
  await leaveCompanyDaily(person.userUid);
  await Invitation.updateMany(
    { userUid, status: "pending" },
    { $set: { status: "revoked" } }
  );
  return projects;
}

/**
 * Who no longer takes part in a step cannot stay responsible for it. Call
 * after the members of steps of this Anfrage changed.
 */
export async function dropLostAssignees(
  submitId: string,
  customerEmail: string | null | undefined
): Promise<void> {
  const steps = await Step.find(
    { submitId, assigneeId: { $ne: null } },
    "members assigneeId"
  ).lean<
    { _id: unknown; assigneeId: unknown; members?: MemberAccessShape[] }[]
  >();
  if (!steps.length) return;
  const assigneeIds = steps.map((step) => step.assigneeId);
  const [customerId, users, members] = await Promise.all([
    findCustomerId(customerEmail),
    User.find({ _id: { $in: assigneeIds } }, "_id").lean<{ _id: unknown }[]>(),
    membersById(assigneeIds),
  ]);
  const exists = new Set(users.map((user) => String(user._id)));
  for (const step of steps) {
    const id = String(step.assigneeId);
    if (
      exists.has(id) &&
      mayBeAssignee(
        { id, accessRights: members.get(id)?.accessRights },
        step,
        customerId
      )
    ) {
      continue;
    }
    await Step.updateOne(
      { _id: step._id, assigneeId: step.assigneeId },
      { $set: { assigneeId: null } }
    );
  }
}
