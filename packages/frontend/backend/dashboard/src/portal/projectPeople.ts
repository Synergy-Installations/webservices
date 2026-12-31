/**
 * Brings the people of a guest company into a project and takes them out
 * again: the project itself, its steps, conversations and folders. Always
 * inside a transaction of the caller, so that access begins and ends at once
 * everywhere. Runs in the company of the project. Server only.
 */
import type { ClientSession, Model } from "mongoose";
import { Types } from "mongoose";
import type { AccessContext, MemberAccessShape } from "../auth/access";
import type { AuditEntityType } from "../auth/audit";
import { withoutMembers } from "../auth/participants";
import Chat from "../db/models/chat";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Vault from "../db/models/vault";
import { recordAudit } from "../platform/auditStore";
import { ASSIGNMENT_LEVELS, type AssignmentLevel } from "./guestRules";

export interface PersonAccount {
  userId: string;
  /** Clerk id; null as long as the person has no account. */
  userAuthId: string | null;
}

/** What was changed, for the Änderungsprotokoll once it is saved. */
export type MemberChange = {
  entityType: Extract<AuditEntityType, "submit" | "step" | "chat" | "vault">;
  entityId: string;
  before: MemberAccessShape[];
  after: MemberAccessShape[];
};

const PARTS = [
  { entityType: "step", model: Step },
  { entityType: "chat", model: Chat },
  { entityType: "vault", model: Vault },
] as const;

const isPerson = (member: MemberAccessShape, person: PersonAccount): boolean =>
  String(member.userUid ?? "") === person.userId ||
  (!!person.userAuthId && member.userAuthId === person.userAuthId);

export const isAmong = (
  members: readonly MemberAccessShape[] | null | undefined,
  person: PersonAccount
): boolean => !!members?.some((member) => isPerson(member, person));

const entryFor = (
  { userId, userAuthId }: PersonAccount,
  rights: readonly string[],
  now: Date
): MemberAccessShape =>
  ({
    userUid: new Types.ObjectId(userId),
    ...(userAuthId ? { userAuthId } : {}),
    rights: [...rights],
    modifiedAt: now,
  }) as unknown as MemberAccessShape;

interface Content {
  _id: unknown;
  members?: MemberAccessShape[];
}

async function saveMembers(
  model: Model<any>,
  entityType: MemberChange["entityType"],
  content: Content,
  after: MemberAccessShape[],
  session: ClientSession
): Promise<MemberChange> {
  await model.updateOne(
    { _id: content._id },
    { $set: { members: after } },
    { session }
  );
  return {
    entityType,
    entityId: String(content._id),
    before: content.members ?? [],
    after,
  };
}

/** Into the project and the chosen steps and folders. */
export async function letPeopleIn(
  submit: Content,
  people: readonly PersonAccount[],
  job: {
    level: AssignmentLevel;
    stepIds: readonly unknown[];
    vaultIds: readonly unknown[];
  },
  session: ClientSession
): Promise<MemberChange[]> {
  if (!people.length) return [];
  const now = new Date();
  const { project, content } = ASSIGNMENT_LEVELS[job.level];
  const join = (
    members: MemberAccessShape[] | undefined,
    rights: readonly string[]
  ) => [
    ...(members ?? []),
    ...people
      .filter((person) => !isAmong(members, person))
      .map((person) => entryFor(person, rights, now)),
  ];
  const changes = [
    await saveMembers(
      Submit,
      "submit",
      submit,
      join(submit.members, project),
      session
    ),
  ];
  for (const { entityType, model, ids } of [
    { ...PARTS[0], ids: job.stepIds },
    { ...PARTS[2], ids: job.vaultIds },
  ]) {
    if (!ids.length) continue;
    // Bound to the project: ids of something else do nothing.
    const contents = await (model as Model<any>)
      .find({ _id: { $in: ids }, submitId: submit._id }, "members")
      .session(session)
      .lean<Content[]>();
    for (const entry of contents) {
      const members = join(entry.members, content);
      changes.push(
        await saveMembers(model, entityType, entry, members, session)
      );
    }
  }
  return changes;
}

/**
 * Into every step, conversation and folder somebody else is in, with the
 * same reading rights there; what they may hand out they do not pass on.
 */
export async function followIntoContent(
  submitId: unknown,
  leaderId: string,
  people: readonly PersonAccount[],
  session: ClientSession
): Promise<MemberChange[]> {
  if (!people.length) return [];
  const now = new Date();
  const changes: MemberChange[] = [];
  for (const { entityType, model } of PARTS) {
    const contents = await (model as Model<any>)
      .find({ submitId }, "members")
      .session(session)
      .lean<Content[]>();
    for (const entry of contents) {
      const leader = entry.members?.find(
        ({ userUid }) => String(userUid ?? "") === leaderId
      );
      const missing = people.filter(
        (person) => !isAmong(entry.members, person)
      );
      if (!leader || !missing.length) continue;
      const rights = (leader.rights ?? []).filter((right) =>
        ["read", "messages", "documents"].includes(right)
      );
      changes.push(
        await saveMembers(
          model,
          entityType,
          entry,
          [
            ...(entry.members ?? []),
            ...missing.map((person) => entryFor(person, rights, now)),
          ],
          session
        )
      );
    }
  }
  return changes;
}

/** Out of everything in the project, whoever let them in there. */
export async function takePeopleOut(
  submit: Content,
  people: readonly PersonAccount[],
  session: ClientSession
): Promise<MemberChange[]> {
  if (!people.length) return [];
  const removed = people.map(({ userId, userAuthId }) => ({
    userUid: userId,
    ...(userAuthId ? { userAuthId } : {}),
  }));
  const changes: MemberChange[] = [];
  for (const { entityType, model } of PARTS) {
    const contents = await (model as Model<any>)
      .find({ submitId: submit._id }, "members")
      .session(session)
      .lean<Content[]>();
    for (const entry of contents) {
      const members = withoutMembers(entry.members, removed);
      if (!members) continue;
      changes.push(
        await saveMembers(model, entityType, entry, members, session)
      );
    }
  }
  const ids = people.map(({ userId }) => new Types.ObjectId(userId));
  await Step.updateMany(
    { submitId: submit._id, assigneeId: { $in: ids } },
    { $set: { assigneeId: null } },
    { session }
  );
  const members = withoutMembers(submit.members, removed);
  if (members) {
    changes.push(await saveMembers(Submit, "submit", submit, members, session));
  }
  return changes;
}

/** Never fails what was already saved (see `recordAudit`). */
export async function recordMemberChanges(
  changes: readonly MemberChange[],
  submitId: string,
  actor: Pick<AccessContext, "userId" | "dbUserId">
): Promise<void> {
  for (const { entityType, entityId, before, after } of changes) {
    await recordAudit(
      actor,
      { entityType, entityId, submitId },
      "update",
      { members: before },
      { members: after }
    );
  }
}
