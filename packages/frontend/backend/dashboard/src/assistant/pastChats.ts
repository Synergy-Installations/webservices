/**
 * „Frühere Gespräche“: conversations somebody has put aside, and how they
 * come back. Server only. `ownerId` is always the person who is logged in;
 * whether they may still read the Anfrage is up to the route.
 */
import type { Model } from "mongoose";
import AssistantChat, { type StoredProposal } from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import { say } from "../language/serverLanguage";
import { wordFilter } from "../platform/searchText";
import {
  type ChatPlace,
  historyOf,
  messagesOf,
  type StoredChat,
  takeOver,
  UNKNOWN_RESULT,
} from "./chatStore";
import { missingUploads } from "./dashboard/uploads";
import { filesIn } from "./history";
import { asTitle, textOfParts, titleOf, wordsIn } from "./talkText";
import type { AssistantMessage } from "./transcript";

async function connect(): Promise<void> {
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

/** A card nobody had decided can no longer be carried out. */
const asOld = (proposal: StoredProposal, now: Date): StoredProposal =>
  ["open", "failed", "running"].includes(proposal.state)
    ? {
        ...proposal,
        state: "old",
        reason: proposal.state === "running" ? UNKNOWN_RESULT : proposal.reason,
        // So that Claude hears of it, should the conversation go on.
        changedAt: now,
      }
    : proposal;

/** Everything but the lock. The messages stay letter for letter the same. */
function talkOf(chat: StoredChat) {
  const history = historyOf(chat);
  return {
    ownerId: chat.ownerId,
    submitId: chat.submitId,
    messages: chat.messages,
    proposals: chat.proposals,
    goneFiles: chat.goneFiles,
    toldUntil: chat.toldUntil,
    contextTokens: chat.contextTokens,
    noticed: chat.noticed ?? [],
    keep: chat.keep ?? null,
    expiresAt: chat.expiresAt,
    lastAt: chat.lastAt ?? chat.updatedAt ?? new Date(),
    title: chat.title ?? titleOf(history),
    words: chat.words?.length ? chat.words : wordsIn(history),
  };
}

/**
 * „Neues Gespräch“: the running one goes to the earlier ones, with what
 * there is of an answer that is being written. If it stops halfway, the
 * conversation is there twice under one id, and the next try goes on.
 */
export async function putAside(place: ChatPlace): Promise<void> {
  const chat = await takeOver(place);
  if (!chat) return;
  if (chat.messages.length) {
    const now = new Date();
    const talk = talkOf(chat);
    await AssistantPastChat.updateOne(
      { _id: chat._id },
      {
        $set: {
          ...talk,
          proposals: talk.proposals.map((proposal) => asOld(proposal, now)),
          leftAt: null,
        },
      },
      { upsert: true }
    );
  }
  await AssistantChat.deleteOne({ _id: chat._id, "run.id": chat.run!.id });
}

/** A conversation in the list. */
export interface ChatEntry {
  id: string;
  title: string;
  submitId: string | null;
  /** ISO, of the last message. */
  lastAt: string;
  /** It is going on where it belongs; only the others lie aside. */
  isRunning: boolean;
}

export interface ChatList<Entry = ChatEntry> {
  chats: Entry[];
  /** For the next page; null: that was all. */
  next: string | null;
}

/** With the name of the Anfrage, which only the route may look up. */
export type NamedEntry = ChatEntry & { project: string | null };

export const CHATS_PER_PAGE = 20;

const ENTRY_FIELDS = "title submitId lastAt";
type StoredEntry = {
  _id: unknown;
  title: string;
  submitId: unknown;
  lastAt: Date;
};

const entryOf =
  (isRunning: boolean) =>
  ({ _id, title, submitId, lastAt }: StoredEntry): ChatEntry => ({
    id: String(_id),
    title,
    submitId: submitId ? String(submitId) : null,
    lastAt: new Date(lastAt).toISOString(),
    isRunning,
  });

/** About which Anfragen the person has talked; the route checks each. */
export async function talkedAbout(ownerId: string): Promise<string[]> {
  await connect();
  const [running, past] = await Promise.all([
    AssistantChat.distinct("submitId", { ownerId }),
    AssistantPastChat.distinct("submitId", { ownerId, leftAt: null }),
  ]);
  return Array.from(
    new Set([...running, ...past].filter(Boolean).map((id) => String(id)))
  );
}

/**
 * The conversations of a person, the latest first: the earlier ones, and
 * those going on elsewhere.
 */
export async function listChats({
  ownerId,
  submitIds,
  here,
  search = "",
  before = null,
}: {
  ownerId: string;
  /** The Anfragen they may still read. */
  submitIds: readonly string[];
  /** Where the person is: what is going on there is open already. */
  here?: string | null;
  search?: string;
  /** `next` of the page before. */
  before?: Date | null;
}): Promise<ChatList> {
  await connect();
  const filter = {
    ownerId,
    title: { $ne: null },
    lastAt: before ? { $lt: before } : { $ne: null },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    ...(wordFilter(search) ?? {}),
  };
  const all = [null, ...submitIds];
  const page = (model: Model<any>, more: object) =>
    model
      .find({ ...filter, ...more }, ENTRY_FIELDS)
      .sort({ lastAt: -1 })
      .limit(CHATS_PER_PAGE + 1)
      .lean<StoredEntry[]>();
  const [running, past] = await Promise.all([
    page(AssistantChat, {
      submitId: { $in: all.filter((id) => id !== (here ?? null)) },
    }),
    page(AssistantPastChat, { submitId: { $in: all }, leftAt: null }),
  ]);
  const ids = new Set(running.map(({ _id }) => String(_id)));
  const found = [
    ...running.map(entryOf(true)),
    // Twice only if something has stopped halfway.
    ...past.filter(({ _id }) => !ids.has(String(_id))).map(entryOf(false)),
  ].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const chats = found.slice(0, CHATS_PER_PAGE);
  return {
    chats,
    next: found.length > CHATS_PER_PAGE ? chats[chats.length - 1].lastAt : null,
  };
}

interface FoundChat {
  model: Model<any>;
  chat: StoredChat;
  isRunning: boolean;
}

/** One of their own, wherever it lies. */
async function findOwn(ownerId: string, id: string): Promise<FoundChat | null> {
  await connect();
  for (const model of [AssistantChat, AssistantPastChat]) {
    const isRunning = model === AssistantChat;
    const chat = await model
      .findOne({ _id: id, ownerId, ...(isRunning ? {} : { leftAt: null }) })
      .lean<StoredChat>();
    if (chat?.messages.length) return { model, chat, isRunning };
  }
  return null;
}

const placeOf = ({ ownerId, submitId }: StoredChat): ChatPlace => ({
  ownerId: String(ownerId),
  submitId: submitId ? String(submitId) : null,
});

/** An earlier conversation to read. */
export interface PastChat extends ChatEntry {
  messages: AssistantMessage[];
}

/** Answer of GET /api/dashboard/assistant/chats/[chatId]. */
export interface ReadChat extends PastChat {
  project: string | null;
  /** „Wird behalten, solange das Projekt besteht.“ */
  kept: string;
}

export async function readOwnChat(
  ownerId: string,
  id: string
): Promise<PastChat | null> {
  const found = await findOwn(ownerId, id);
  if (!found) return null;
  const { chat, isRunning } = found;
  const { title, lastAt } = talkOf(chat);
  return {
    ...entryOf(isRunning)({
      _id: chat._id,
      title: title ?? "",
      submitId: chat.submitId,
      lastAt,
    }),
    messages: messagesOf({
      ...chat,
      goneFiles: [
        ...chat.goneFiles,
        ...(await missingUploads(placeOf(chat), filesIn(historyOf(chat)))),
      ],
    }),
  };
}

/** Null if there is nothing by this id, or nothing left of the name. */
export async function renameChat(
  ownerId: string,
  id: string,
  name: string
): Promise<string | null> {
  const title = asTitle(name);
  const found = title && (await findOwn(ownerId, id));
  if (!found) return null;
  await found.model.updateOne(
    { _id: id, ownerId },
    { $set: { title } },
    { timestamps: false }
  );
  return title;
}

/** For good, files of the project not touched. */
export async function deleteChat(
  ownerId: string,
  id: string
): Promise<boolean> {
  await connect();
  const filter = { _id: id, ownerId };
  const [running, past] = await Promise.all([
    AssistantChat.deleteOne(filter),
    AssistantPastChat.deleteOne({ ...filter, leftAt: null }),
  ]);
  return running.deletedCount + past.deletedCount > 0;
}

/**
 * „Weiterführen“: the earlier conversation is the running one again, and the
 * one that was running lies aside. Says where it goes on. Null if it is gone
 * or somebody was faster in another window.
 */
export async function resumeChat(
  ownerId: string,
  id: string
): Promise<ChatPlace | null> {
  const found = await findOwn(ownerId, id);
  if (!found) return null;
  const place = placeOf(found.chat);
  if (found.isRunning) return place;
  await putAside(place);
  // Read again: a half move of before may just have been finished.
  const chat = (await findOwn(ownerId, id))?.chat;
  if (!chat) return null;
  try {
    await AssistantChat.create({ _id: chat._id, ...talkOf(chat), run: null });
  } catch (error) {
    if ((error as { code?: number } | null)?.code === 11000) return null;
    throw error;
  }
  await AssistantPastChat.deleteOne({ _id: chat._id, ownerId });
  return place;
}

/**
 * „Alle herunterladen“: everything the person and the assistant have said to
 * each other, as they see it, the latest first. `names`: the Anfragen they
 * may still read.
 */
export async function chatsAsText(
  ownerId: string,
  names: ReadonlyMap<string, string>
): Promise<string> {
  await connect();
  const filter = {
    ownerId,
    title: { $ne: null },
    submitId: { $in: [null, ...Array.from(names.keys())] },
  };
  const chats = (
    await Promise.all([
      AssistantChat.find(filter).lean<StoredChat[]>(),
      AssistantPastChat.find({ ...filter, leftAt: null }).lean<StoredChat[]>(),
    ])
  )
    .flat()
    .map((chat) => ({ chat, ...talkOf(chat) }))
    .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
  const day = (date: Date) =>
    date.toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" });
  return chats
    .map(({ chat, title, submitId, lastAt }) =>
      [
        `=== ${title}`,
        [day(lastAt), submitId && names.get(String(submitId))]
          .filter(Boolean)
          .join(" · "),
        ...messagesOf(chat).map(
          ({ role, parts }) =>
            `${say(role === "user" ? "Frage" : "Antwort")}: ${textOfParts(parts, say)}`
        ),
      ].join("\n\n")
    )
    .join("\n\n\n");
}
