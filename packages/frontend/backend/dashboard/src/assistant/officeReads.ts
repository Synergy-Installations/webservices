/**
 * „Das Büro darf Gespräche zu Projekten lesen“ (switch
 * `assistantOfficeReads`): what an administrator gets to see of other
 * people's conversations. Only those about a project, and of them only the
 * questions that were asked while the notice stood above them, with their
 * answers. Server only.
 */
import type { Model } from "mongoose";
import AssistantChat from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import { isFeatureOn } from "../platform/featureStore";
import { historyOf, messagesOf, type StoredChat } from "./chatStore";
import { missingUploads } from "./dashboard/uploads";
import {
  filesIn,
  type HistoryBlock,
  type HistoryMessage,
  isQuestion,
} from "./history";
import { asTitle, titleOf, wordsIn } from "./talkText";
import { type AssistantMessage, PROPOSED } from "./transcript";

/** Is it on, and is this a conversation it counts for? */
export const officeMayRead = async (
  submitId: string | null
): Promise<boolean> =>
  !!submitId && (await isFeatureOn("assistantOfficeReads"));

/** The questions with these places, each up to the next question. */
export function readablePart(
  history: readonly HistoryMessage[],
  noticed: readonly number[]
): HistoryMessage[] {
  const starts = new Set(noticed);
  let isOpen = false;
  return history.filter((message, index) => {
    if (isQuestion(message)) isOpen = starts.has(index);
    return isOpen;
  });
}

/** Without thinking, tools and what only Claude was told. */
export function onlyVisible(
  history: readonly HistoryMessage[]
): HistoryMessage[] {
  const visible = (message: HistoryMessage): HistoryBlock[] => {
    const { role, content } = message;
    if (role === "system") return [];
    if (role === "assistant") {
      return content.filter(({ type }) => type === "text");
    }
    if (isQuestion(message)) {
      return content.filter(
        ({ type }, index) => type === "assistant_file" || index === 0
      );
    }
    return content.flatMap((block): HistoryBlock[] => {
      if (block.type !== "tool_result") return [];
      const cards = block.content.filter(
        (part) => part.type === "text" && PROPOSED.test(part.text)
      );
      return cards.length ? [{ ...block, content: cards }] : [];
    });
  };
  return history.flatMap((message) => {
    const content = visible(message);
    return content.length ? [{ ...message, content }] : [];
  });
}

const noticedIn = (submitId: string) => ({
  submitId,
  "noticed.0": { $exists: true },
  $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
});

/** Everything of a conversation the office may read, and nothing else. */
function shared(chat: StoredChat) {
  const history = onlyVisible(
    readablePart(historyOf(chat), chat.noticed ?? [])
  );
  return {
    history,
    // Its name may be the first question, from before the notice.
    title: titleOf(history) ?? "",
    questions: history.filter(isQuestion).length,
  };
}

/** A conversation in the list for the office: who and when, not yet what. */
export interface OfficeChatEntry {
  id: string;
  ownerId: string;
  /** ISO, of the last message. */
  lastAt: string;
  /** So many questions may be read. */
  questions: number;
  /** The person has left the company. */
  hasLeft: boolean;
}

const SHOWN = 100;

export async function listForOffice(
  submitId: string
): Promise<OfficeChatEntry[]> {
  const found = await Promise.all(
    [AssistantChat, AssistantPastChat].map((model: Model<any>) =>
      model
        .find(noticedIn(submitId), "ownerId lastAt noticed leftAt")
        .sort({ lastAt: -1 })
        .limit(SHOWN)
        .lean<
          {
            _id: unknown;
            ownerId: unknown;
            lastAt: Date;
            noticed: number[];
            leftAt?: Date | null;
          }[]
        >()
    )
  );
  return found
    .flat()
    .map(({ _id, ownerId, lastAt, noticed, leftAt }) => ({
      id: String(_id),
      ownerId: String(ownerId),
      lastAt: new Date(lastAt).toISOString(),
      questions: noticed.length,
      hasLeft: !!leftAt,
    }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    .slice(0, SHOWN);
}

export interface OfficeChat extends OfficeChatEntry {
  title: string;
  messages: AssistantMessage[];
}

/** One of them. The route writes down that it was opened. */
export async function readForOffice(
  submitId: string,
  id: string
): Promise<OfficeChat | null> {
  const filter = { _id: id, ...noticedIn(submitId) };
  const chat =
    (await AssistantChat.findOne(filter).lean<StoredChat>()) ??
    (await AssistantPastChat.findOne(filter).lean<
      StoredChat & { leftAt?: Date | null }
    >());
  if (!chat) return null;
  const { history, title, questions } = shared(chat);
  const ownerId = String(chat.ownerId);
  return {
    id,
    ownerId,
    title,
    questions,
    lastAt: new Date(chat.lastAt ?? 0).toISOString(),
    hasLeft: !!(chat as { leftAt?: Date | null }).leftAt,
    messages: messagesOf({
      messages: history.map((message) => JSON.stringify(message)),
      proposals: chat.proposals,
      goneFiles: [
        ...chat.goneFiles,
        ...(await missingUploads({ ownerId, submitId }, filesIn(history))),
      ],
    }),
  };
}

/**
 * Somebody leaves the company: of their conversations about projects only
 * what the office may read stays, as an earlier conversation that nobody can
 * go on with. Call it before the rest is deleted. False if nothing stays.
 */
export async function keepForOffice(ownerId: string): Promise<boolean> {
  if (!(await isFeatureOn("assistantOfficeReads"))) return false;
  let isAny = false;
  const where = {
    ownerId,
    submitId: { $ne: null },
    "noticed.0": { $exists: true },
  };
  for (const model of [AssistantChat, AssistantPastChat] as Model<any>[]) {
    const chats = await model
      .find({ ...where, ...(model === AssistantChat ? {} : { leftAt: null }) })
      .lean<StoredChat[]>();
    for (const chat of chats) {
      isAny = true;
      const { history, title } = shared(chat);
      const messages = history.map((message) => JSON.stringify(message));
      const said = messages.join("\n");
      await AssistantPastChat.updateOne(
        { _id: chat._id },
        {
          $set: {
            ownerId: chat.ownerId,
            submitId: chat.submitId,
            messages,
            proposals: chat.proposals.filter(({ id }) =>
              new RegExp(`\\b${id}\\b`).test(said)
            ),
            goneFiles: chat.goneFiles,
            toldUntil: chat.toldUntil,
            contextTokens: 0,
            title: asTitle(title),
            words: wordsIn(history),
            noticed: history.flatMap((message, index) =>
              isQuestion(message) ? [index] : []
            ),
            lastAt: chat.lastAt,
            keep: chat.keep,
            expiresAt: chat.expiresAt,
            leftAt: new Date(),
          },
        },
        { upsert: true }
      );
    }
  }
  return isAny;
}
