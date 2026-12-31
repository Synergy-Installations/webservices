/**
 * Guest companies in the projects of the company of the frame. Everything
 * here runs in the company whose project it is, also when the guest company
 * asks (portal/guestJobs.ts looks after whether it may). Server only.
 *
 * The people of a guest company are ordinary members of the project; what
 * makes them guests of a job is only in the assignment. Every change goes
 * through one transaction that also writes the assignment, so two at the
 * same moment never pass each other: whoever comes second starts anew and
 * sees that the job is over.
 */
import mongoose, { type ClientSession, Types } from "mongoose";
import type { AccessContext, MemberAccessShape } from "../auth/access";
import GuestAssignment, {
  type GuestAssignmentInterface,
} from "../db/models/guestAssignment";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import Vault from "../db/models/vault";
import { dbConnect } from "../db/utils/mongodb";
import { recordChanges } from "../platform/auditStore";
import {
  ASSIGNMENT_LEVELS,
  ASSIGNMENT_LIMITS,
  type AssignmentInput,
  type AssignmentSide,
  type GuestRefusal,
  periodText,
} from "./guestRules";
import {
  followIntoContent,
  isAmong,
  letPeopleIn,
  type MemberChange,
  type PersonAccount,
  recordMemberChanges,
  takePeopleOut,
} from "./projectPeople";

export type StoredAssignment = GuestAssignmentInterface;
type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/** Ends a transaction without saving anything. */
export class GuestProblem extends Error {
  constructor(
    readonly code: GuestRefusal,
    message = ""
  ) {
    super(message || code);
  }
}

async function inTransaction<T>(
  work: (session: ClientSession) => Promise<T>
): Promise<T> {
  await dbConnect();
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}

export async function accountsOf(
  userIds: readonly unknown[]
): Promise<PersonAccount[]> {
  if (!userIds.length) return [];
  const users = await User.find(
    { _id: { $in: userIds } },
    "createdUserAuthId"
  ).lean<{ _id: unknown; createdUserAuthId?: string | null }[]>();
  return users.map((user) => ({
    userId: String(user._id),
    userAuthId: user.createdUserAuthId ?? null,
  }));
}

export async function assignmentsOf(
  submitId: string
): Promise<StoredAssignment[]> {
  await dbConnect();
  return GuestAssignment.find({ submitId })
    .sort({ createdAt: -1 })
    .lean<StoredAssignment[]>();
}

export const findAssignment = (filter: Record<string, unknown>) =>
  GuestAssignment.findOne(filter).lean<StoredAssignment>();

/** Companies this one worked with: they accepted a job at some time. */
export async function knownGuestCompanies(): Promise<string[]> {
  await dbConnect();
  const ids: unknown[] = await GuestAssignment.distinct("guestCompanyId", {
    kind: "job",
    acceptedAt: { $ne: null },
  });
  return ids.filter((id): id is string => typeof id === "string");
}

/** Offers a job. The chosen steps and folders are those of the project. */
export async function offerJob(
  submitId: string,
  input: AssignmentInput,
  actor: Actor
): Promise<StoredAssignment> {
  await dbConnect();
  const target = input.guestCompanyId
    ? { guestCompanyId: input.guestCompanyId }
    : { emailAddress: input.emailAddress };
  const isOpen = {
    submitId,
    kind: "job",
    state: { $in: ["offered", "accepted"] },
  };
  if (await GuestAssignment.exists({ ...isOpen, ...target })) {
    throw new GuestProblem("ALREADY_THERE");
  }
  const own = async (model: typeof Step | typeof Vault, ids: string[]) =>
    ids.length
      ? (
          await (model as mongoose.Model<any>)
            .find({ _id: { $in: ids }, submitId }, "_id")
            .lean<{ _id: Types.ObjectId }[]>()
        ).map(({ _id }) => _id)
      : [];
  const made = await GuestAssignment.create({
    ...input,
    submitId,
    stepIds: await own(Step, input.stepIds),
    vaultIds: await own(Vault, input.vaultIds),
    state: "offered",
    createdBy: actor.dbUserId,
  });
  await recordAssignment(made, actor, "create", [
    { key: "Umfang", before: null, after: input.scope },
    { key: "Zeitraum", before: null, after: periodText(input) },
    {
      key: "Rechte",
      before: null,
      after: ASSIGNMENT_LEVELS[input.level].name,
    },
  ]);
  return made.toObject() as StoredAssignment;
}

export const recordAssignment = (
  { _id, submitId, kind }: Pick<StoredAssignment, "_id" | "submitId" | "kind">,
  actor: Actor,
  action: "create" | "update",
  changes: { key: string; before: unknown; after: unknown }[]
): Promise<void> =>
  recordChanges(
    actor,
    {
      entityType: "assignment",
      entityId: String(_id),
      submitId: String(submitId),
    },
    action,
    "release",
    changes,
    kind === "customer" ? "Firma des Kunden" : "Subfirma"
  );

/** A question or an answer, as long as the offer is open or the job runs. */
export async function addNote(
  filter: Record<string, unknown>,
  side: AssignmentSide,
  text: string,
  actor: Actor,
  /** The guest company that asks takes the offer up. */
  set: Record<string, unknown> = {}
): Promise<StoredAssignment> {
  return inTransaction(async (session) => {
    const job = await GuestAssignment.findOne(filter)
      .session(session)
      .lean<StoredAssignment>();
    if (!job || !["offered", "accepted"].includes(job.state)) {
      throw new GuestProblem("NOT_OPEN");
    }
    if (job.notes.length >= ASSIGNMENT_LIMITS.notes) {
      throw new GuestProblem("TOO_MANY_NOTES");
    }
    const notes = [
      ...job.notes,
      {
        side,
        text,
        at: new Date(),
        byUserId: new Types.ObjectId(actor.dbUserId),
      },
    ];
    await GuestAssignment.updateOne(
      { _id: job._id },
      { $set: { ...set, notes } },
      { session }
    );
    return { ...job, ...set, notes } as StoredAssignment;
  });
}

/** From „offered“ to accepted or declined; once only. */
export async function answerOffer(
  filter: Record<string, unknown>,
  state: "accepted" | "declined",
  guestCompanyId: string,
  actor: Actor
): Promise<StoredAssignment> {
  await dbConnect();
  const now = new Date();
  const job = await GuestAssignment.findOneAndUpdate(
    { ...filter, state: "offered" },
    {
      $set: {
        state,
        guestCompanyId,
        ...(state === "accepted"
          ? { acceptedAt: now }
          : { endedAt: now, endedBy: "guest" }),
      },
    },
    { new: true }
  ).lean<StoredAssignment>();
  if (!job) throw new GuestProblem("NOT_OPEN");
  await recordAssignment(job, actor, "update", [
    {
      key: "Stand",
      before: "angeboten",
      after: state === "accepted" ? "angenommen" : "abgelehnt",
    },
  ]);
  return job;
}

/**
 * Who of the guest company works in the project from now on. `userIds` are
 * checked: people of that company. Says who could not be let in.
 */
export async function setPeople(
  filter: Record<string, unknown>,
  userIds: readonly string[],
  actor: Actor,
  /** People of a customer get into the content this person is in. */
  customerId: string | null = null
): Promise<{ job: StoredAssignment; refused: string[] }> {
  const wanted = await accountsOf(userIds);
  const { job, refused, changes } = await inTransaction(async (session) => {
    const job = await GuestAssignment.findOne({ ...filter, state: "accepted" })
      .session(session)
      .lean<StoredAssignment>();
    if (!job) throw new GuestProblem("ENDED");
    const submit = await Submit.findById(job.submitId, "members")
      .session(session)
      .lean<any>();
    if (!submit) throw new GuestProblem("ENDED");
    const before = new Set(job.people.map(({ userId }) => String(userId)));
    const keptOut = new Set(job.keptOut.map(String));
    // Somebody who takes part on their own (the customer of the project, a
    // person invited by name) does not belong to this job: ending it must
    // not take that away.
    const refused = wanted.filter(
      (person) =>
        keptOut.has(person.userId) ||
        (!before.has(person.userId) && isAmong(submit.members, person))
    );
    const stays = wanted.filter((person) => !refused.includes(person));
    const gone = await accountsOf(
      Array.from(before).filter(
        (id) => !stays.some(({ userId }) => userId === id)
      )
    );
    const changes = await takePeopleOut(submit, gone, session);
    const left = changes.find(({ entityType }) => entityType === "submit");
    changes.push(
      ...(await letPeopleIn(
        { ...submit, members: left?.after ?? submit.members },
        stays,
        job,
        session
      ))
    );
    if (job.kind === "customer" && customerId) {
      changes.push(
        ...(await followIntoContent(submit._id, customerId, stays, session))
      );
    }
    const now = new Date();
    const people = stays.map(({ userId }) => ({
      userId: new Types.ObjectId(userId),
      since:
        job.people.find((entry) => String(entry.userId) === userId)?.since ??
        now,
    }));
    await GuestAssignment.updateOne(
      { _id: job._id },
      { $set: { people, updatedAt: now } },
      { session }
    );
    return {
      job: { ...job, people },
      refused: refused.map(({ userId }) => userId),
      changes,
    };
  });
  await recordMemberChanges(changes, String(job.submitId), actor);
  return { job, refused };
}

/** Over, by either side: nobody of the guest company gets in any more. */
export async function endJob(
  filter: Record<string, unknown>,
  side: AssignmentSide,
  actor: Actor
): Promise<StoredAssignment> {
  const { job, changes } = await inTransaction(async (session) => {
    const job = await GuestAssignment.findOne({
      ...filter,
      state: { $in: ["offered", "accepted"] },
    })
      .session(session)
      .lean<StoredAssignment>();
    if (!job) throw new GuestProblem("NOT_OPEN");
    const now = new Date();
    const set = { state: "ended" as const, endedAt: now, endedBy: side };
    await GuestAssignment.updateOne(
      { _id: job._id },
      { $set: set },
      { session }
    );
    const submit = await Submit.findById(job.submitId, "members")
      .session(session)
      .lean<any>();
    const people = await accountsOf(job.people.map(({ userId }) => userId));
    const changes: MemberChange[] = submit
      ? await takePeopleOut(submit, people, session)
      : [];
    return { job: { ...job, ...set }, changes };
  });
  await recordAssignment(job, actor, "update", [
    { key: "Stand", before: "offen", after: "beendet" },
  ]);
  await recordMemberChanges(changes, String(job.submitId), actor);
  return job;
}

/* The member list of the project ------------------------------------- */

/**
 * Lets somebody into the project or takes them out. The list is stored as a
 * whole, so it is read and written in one go: what somebody else saves at the
 * same moment stays. `change` gets the list as it is now and may run more
 * than once; null leaves everything as it is.
 *
 * Returns the list as it is afterwards, or null if the project is gone.
 */
export async function changeMembers(
  submitId: string,
  change: (
    members: MemberAccessShape[]
  ) => readonly Record<string, unknown>[] | null,
  actor: Actor
): Promise<MemberAccessShape[] | null> {
  const result = await inTransaction(async (session) => {
    const submit = await Submit.findById(submitId, "members")
      .session(session)
      .lean<{ members?: MemberAccessShape[] }>();
    if (!submit) return null;
    const before = submit.members ?? [];
    const after = change(before) as MemberAccessShape[] | null;
    if (!after) return { before, after: before };
    await Submit.updateOne(
      { _id: submitId },
      { $set: { members: after } },
      { session, runValidators: true }
    );
    return { before, after };
  });
  if (!result) return null;
  const { before, after } = result;
  if (after !== before) {
    await recordMemberChanges(
      [{ entityType: "submit", entityId: submitId, before, after }],
      submitId,
      actor
    );
  }
  return after;
}

/** Whom an ended job must keep out of this project. */
async function formerGuests(submitId: string): Promise<Set<string>> {
  const jobs = await GuestAssignment.find(
    { submitId, acceptedAt: { $ne: null } },
    "state people"
  ).lean<Pick<StoredAssignment, "state" | "people">[]>();
  const of = (isRunning: boolean) =>
    jobs
      .filter(({ state }) => (state === "accepted") === isRunning)
      .flatMap(({ people }) => people.map(({ userId }) => String(userId)));
  const running = new Set(of(true));
  return new Set(of(false).filter((id) => !running.has(id)));
}

/**
 * A member list somebody is about to save may be older than the end of a
 * job. Whoever was there only for that job does not come back this way.
 */
export async function withoutFormerGuests<T extends { userUid?: unknown }>(
  submitId: string,
  members: readonly T[]
): Promise<T[]> {
  const out = await formerGuests(submitId);
  return members.filter(({ userUid }) => !out.has(String(userUid)));
}

/**
 * After the project saved its members: a job may have ended meanwhile, and
 * whoever the project took out stays out of their job.
 */
export async function settleGuests(
  submitId: string,
  actor: Actor
): Promise<void> {
  const changes = await inTransaction(async (session) => {
    const submit = await Submit.findById(submitId, "members")
      .session(session)
      .lean<any>();
    if (!submit) return [];
    const jobs = await GuestAssignment.find({
      submitId,
      acceptedAt: { $ne: null },
    })
      .session(session)
      .lean<StoredAssignment[]>();
    const running = new Set<string>();
    for (const job of jobs.filter(({ state }) => state === "accepted")) {
      const accounts = await accountsOf(job.people.map(({ userId }) => userId));
      const there = new Set(
        accounts
          .filter((person) => isAmong(submit.members, person))
          .map(({ userId }) => userId)
      );
      there.forEach((id) => running.add(id));
      const gone = job.people.filter(
        ({ userId }) => !there.has(String(userId))
      );
      if (!gone.length) continue;
      await GuestAssignment.updateOne(
        { _id: job._id },
        {
          $set: {
            people: job.people.filter(({ userId }) =>
              there.has(String(userId))
            ),
            keptOut: [...job.keptOut, ...gone.map(({ userId }) => userId)],
          },
        },
        { session }
      );
    }
    const over = jobs
      .filter(({ state }) => state !== "accepted")
      .flatMap(({ people }) => people.map(({ userId }) => String(userId)))
      .filter((id) => !running.has(id));
    return takePeopleOut(submit, await accountsOf(over), session);
  });
  await recordMemberChanges(changes, submitId, actor);
}

/**
 * Somebody is invited by name on purpose: from now on they are there on
 * their own, whatever becomes of the jobs of their company.
 */
export async function invitedByName(
  submitId: string,
  userId: string
): Promise<void> {
  await dbConnect();
  const jobs = await GuestAssignment.find(
    { submitId, "people.userId": new Types.ObjectId(userId) },
    "people"
  ).lean<Pick<StoredAssignment, "_id" | "people">[]>();
  for (const { _id, people } of jobs) {
    await GuestAssignment.updateOne(
      { _id },
      { $set: { people: people.filter((p) => String(p.userId) !== userId) } }
    );
  }
}

/** As what does this person take part for their company right now, if so? */
export async function takesPartAs(
  submitId: string,
  dbUserId: string
): Promise<Pick<StoredAssignment, "kind" | "emailAddress"> | null> {
  return GuestAssignment.findOne(
    {
      submitId,
      state: "accepted",
      "people.userId": new Types.ObjectId(dbUserId),
    },
    "kind emailAddress"
  ).lean<Pick<StoredAssignment, "kind" | "emailAddress">>();
}

/** Who works in the project for a Subfirma right now, by Mongo `User._id`. */
export async function workingGuests(submitId: unknown): Promise<Set<string>> {
  const jobs = await GuestAssignment.find(
    { submitId, state: "accepted", kind: "job" },
    "people"
  ).lean<Pick<StoredAssignment, "people">[]>();
  return new Set(
    jobs.flatMap(({ people }) => people.map(({ userId }) => String(userId)))
  );
}
