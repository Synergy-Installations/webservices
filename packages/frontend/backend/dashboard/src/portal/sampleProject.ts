/**
 * The sample project of the company of the frame: put there on request, gone
 * with one click. At most one per company (index in db/models/submit.ts).
 * Server only; the routes check that an admin asks.
 */
import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import type { AccessContext } from "../auth/access";
import Chat from "../db/models/chat";
import Message from "../db/models/message";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Vault from "../db/models/vault";
import { dbConnect } from "../db/utils/mongodb";
import {
  SAMPLE_CHAT,
  SAMPLE_CUSTOMER,
  SAMPLE_FOLDER,
  SAMPLE_STEPS,
  SAMPLE_TITLE,
} from "./sampleContent";

export async function findSample(): Promise<string | null> {
  await dbConnect();
  const found = await Submit.findOne({ isSample: true }, "_id").lean<{
    _id: unknown;
  }>();
  return found ? String(found._id) : null;
}

type Person = Pick<AccessContext, "userId" | "dbUserId">;

/** Creates it, or finds the one that is there already. */
export async function makeSample(person: Person, now = new Date()) {
  const there = await findSample();
  if (there) return there;
  const submitId = new Types.ObjectId();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => save(submitId, person, now, session));
  } catch (error) {
    // Twice at the same moment: the other one is there now.
    const other = await findSample();
    if (other) return other;
    throw error;
  } finally {
    await session.endSession();
  }
  return String(submitId);
}

async function save(
  submitId: Types.ObjectId,
  person: Person,
  now: Date,
  session: mongoose.ClientSession
): Promise<void> {
  const members = [
    {
      userUid: new Types.ObjectId(person.dbUserId),
      userAuthId: person.userId,
      rights: ["read", "write", "assignRights"],
      modifiedAt: now,
    },
  ];
  const steps = SAMPLE_STEPS.map((step, order) => ({
    _id: new Types.ObjectId(),
    submitId,
    order,
    title: step.title,
    description: step.text,
    visibility: "private",
    members,
    createdAt: now,
    tasks: step.tasks.map(({ title, done }, index) => ({
      id: randomUUID(),
      title,
      order: index,
      needsPhoto: false,
      photos: [],
      done: !!done,
      doneAt: done ? now : null,
      doneBy: done ? person.dbUserId : null,
    })),
  }));
  const current = SAMPLE_STEPS.findIndex(({ isCurrent }) => isCurrent);
  const chatId = new Types.ObjectId();
  await Submit.create(
    [
      {
        _id: submitId,
        isSample: true,
        source: "manual",
        title: SAMPLE_TITLE,
        data: {},
        manual: {
          ...SAMPLE_CUSTOMER,
          services: [...SAMPLE_CUSTOMER.services],
          createdBy: {
            userId: person.userId,
            dbUserId: person.dbUserId,
            name: "",
          },
        },
        members,
        currentStepId: steps[current]._id,
        createdAt: now,
      },
    ],
    { session }
  );
  await Step.insertMany(steps, { session });
  await Chat.create(
    [
      {
        _id: chatId,
        submitId,
        title: SAMPLE_CHAT.title,
        visibility: "private",
        members,
        createdAt: now,
      },
    ],
    { session }
  );
  await Message.insertMany(
    SAMPLE_CHAT.messages.map((message, index) => ({
      submitId,
      chatId,
      sentByUserId: new Types.ObjectId(person.dbUserId),
      message,
      createdAt: new Date(now.getTime() + index),
    })),
    { session }
  );
  await Vault.create(
    [
      {
        submitId,
        title: SAMPLE_FOLDER.title,
        description: SAMPLE_FOLDER.description,
        visibility: "private",
        members,
        createdAt: now,
      },
    ],
    { session }
  );
}
