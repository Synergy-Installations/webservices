/**
 * „Rundgang“ in the database, in the company of the frame. It stands beside
 * the other things a person set up for themselves. Server only.
 */
import { Types } from "mongoose";
import Chat from "../db/models/chat";
import PersonalSetup, {
  type PersonalSetupInterface,
} from "../db/models/personalSetup";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Vault from "../db/models/vault";
import { dbConnect } from "../db/utils/mongodb";
import { findSample, makeSample } from "../portal/sampleProject";
import type { TourProject } from "./chapters";
import { hasFinished, readTourState, type TourState } from "./state";

export async function ownTour(
  userId: string
): Promise<{ state: TourState; asked: number }> {
  await dbConnect();
  const doc = await PersonalSetup.findOne(
    { userId },
    "tour tourAsked"
  ).lean<PersonalSetupInterface>();
  return { state: readTourState(doc?.tour), asked: doc?.tourAsked ?? 0 };
}

export async function saveOwnTour(
  userId: string,
  state: TourState,
  /** From the beginning: the questions are there again. */
  isNew = false
): Promise<void> {
  await PersonalSetup.updateOne(
    { userId },
    {
      $set: {
        tour: state,
        ...(isNew ? { tourAsked: 0 } : {}),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

/**
 * Counts a question to Claude before it is asked. False: there is none left,
 * also if two were asked at the same moment.
 */
export async function takeQuestion(
  userId: string,
  max: number
): Promise<boolean> {
  const { modifiedCount } = await PersonalSetup.updateOne(
    {
      userId,
      tour: { $ne: null },
      $or: [{ tourAsked: null }, { tourAsked: { $lt: max } }],
    },
    { $inc: { tourAsked: 1 } }
  );
  return modifiedCount > 0;
}

/** Who of these is through. Nothing else about them leaves this function. */
export async function finishedAmong(
  userIds: readonly string[]
): Promise<Set<string>> {
  const docs = await PersonalSetup.find(
    { userId: { $in: userIds.map((id) => new Types.ObjectId(id)) } },
    "userId tour"
  ).lean<PersonalSetupInterface[]>();
  return new Set(
    docs
      .filter(({ tour }) => hasFinished(tour))
      .map((doc) => String(doc.userId))
  );
}

type Person = Parameters<typeof makeSample>[0];

const idOf = (value: unknown): string | null => (value ? String(value) : null);

/** The sample project, if the company has one. */
export async function sampleForTour(): Promise<TourProject | null> {
  const id = await findSample();
  return id ? projectForTour(id, true) : null;
}

/**
 * Makes the sample project or finds it, and lets this person in. Everybody
 * in the office tries things in the same one; only the office calls this.
 */
export async function openSample(person: Person): Promise<void> {
  const sampleId = await makeSample(person);
  const member = {
    userUid: new Types.ObjectId(person.dbUserId),
    userAuthId: person.userId,
    rights: ["read", "write"],
    modifiedAt: new Date(),
  };
  const isNew = {
    "members.userUid": { $ne: new Types.ObjectId(person.dbUserId) },
  };
  await Submit.updateOne(
    { _id: sampleId, ...isNew },
    { $push: { members: member } }
  );
  const places = { submitId: new Types.ObjectId(sampleId), ...isNew };
  await Promise.all([
    Step.updateMany(places, { $push: { members: member } }),
    Chat.updateMany(places, { $push: { members: member } }),
    Vault.updateMany(places, { $push: { members: member } }),
  ]);
}

export async function projectForTour(
  id: string,
  isSample: boolean
): Promise<TourProject | null> {
  const project = await Submit.findById(id, "currentStepId").lean<{
    currentStepId?: unknown;
  }>();
  return project
    ? { id, stepId: isSample ? idOf(project.currentStepId) : null, isSample }
    : null;
}
