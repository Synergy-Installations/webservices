import { Types } from "mongoose";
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
 * id. Their open invitations count as accepted.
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
  } catch (error) {
    console.error("LINK_MEMBER_ENTRIES_FAILED", dbUserId, error);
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
  const [customerId, users] = await Promise.all([
    findCustomerId(customerEmail),
    User.find(
      { _id: { $in: steps.map((step) => step.assigneeId) } },
      "accessRights"
    ).lean<{ _id: unknown; accessRights?: unknown }[]>(),
  ]);
  const rightsOf = new Map(
    users.map((user) => [String(user._id), user.accessRights])
  );
  for (const step of steps) {
    const id = String(step.assigneeId);
    if (
      rightsOf.has(id) &&
      mayBeAssignee({ id, accessRights: rightsOf.get(id) }, step, customerId)
    ) {
      continue;
    }
    await Step.updateOne(
      { _id: step._id, assigneeId: step.assigneeId },
      { $set: { assigneeId: null } }
    );
  }
}
