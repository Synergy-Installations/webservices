/**
 * The conversations with the assistant in the dashboard that are going on.
 * Earlier ones are in pastChats.ts, how long they are kept in
 * keepingStore.ts. Server only; for the assistant on the website nothing is
 * stored.
 *
 * `ownerId` is always the person who is logged in, never something from the
 * request. For a conversation about an Anfrage the route first checks that
 * the person may still read it.
 */
import { randomUUID } from "node:crypto";
import AssistantChat, {
  type StoredProposal,
  type StoredTalk,
} from "../db/models/assistantChat";
import { type HistoryMessage, isQuestion, isUnanswered } from "./history";
import { expiresAtOf, type KeepRule } from "./keeping";
import { ruleFor } from "./keepingStore";
import {
  applyEdits,
  asksTwice,
  type AssistantProposal,
  type ProposalDecision,
  type ProposalDraft,
  statesBefore,
} from "./proposals";
import { titleOf, wordsIn } from "./talkText";
import { type AssistantMessage, transcriptOf } from "./transcript";

export interface ChatPlace {
  /** Mongo `User._id` of who is logged in. */
  ownerId: string;
  /** Null for the conversation outside of an Anfrage. */
  submitId: string | null;
}

/** A route ends after 60 seconds; then its lock counts no more. */
const LOCK_MS = 70_000;
/** After this time the browser will no longer say what came of a call. */
const CALL_MS = 60_000;
/** An answer that is being stopped is waited for. */
const STOP_WAIT_MS = 5_000;

/** Tokens; above that a conversation gets slow and expensive. */
export const MAX_CONTEXT_TOKENS = 200_000;

export const UNKNOWN_RESULT =
  "Unklar, ob es geklappt hat. Bitte auf der Seite nachsehen.";

/** As it is stored. What came later is missing in old ones. */
export type StoredChat = Omit<StoredTalk, "lastAt"> & {
  _id: unknown;
  lastAt?: Date | null;
  updatedAt?: Date;
  run?: { id: string; until: Date; stop: boolean } | null;
};

async function connect(): Promise<void> {
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

/** In the company of the frame: each has conversations of its own. */
const filterOf = ({ ownerId, submitId }: ChatPlace) => ({ ownerId, submitId });

async function read(place: ChatPlace): Promise<StoredChat | null> {
  await connect();
  return AssistantChat.findOne(filterOf(place)).lean<StoredChat>();
}

export const historyOf = (
  chat: Pick<StoredTalk, "messages">
): HistoryMessage[] => chat.messages.map((message) => JSON.parse(message));

const isRunning = (chat: StoredChat, now: number): boolean =>
  !!chat.run && new Date(chat.run.until).getTime() > now;

/** A call whose result never came counts as failed. */
function proposalOf(stored: StoredProposal, now: number): AssistantProposal {
  const { id, state, reason } = stored;
  const card: ProposalDraft = JSON.parse(stored.card);
  if (
    state === "running" &&
    now - new Date(stored.changedAt).getTime() > CALL_MS
  ) {
    return { ...card, id, state: "failed", reason: UNKNOWN_RESULT };
  }
  return { ...card, id, state, ...(reason ? { reason } : {}) };
}

export interface ChatView {
  messages: AssistantMessage[];
  /**
   * - ready: waits for a question;
   * - running: an answer is being written, ask again in a moment;
   * - open: the last question has no answer yet, e.g. after an error; send
   *   no question to go on.
   */
  state: "ready" | "running" | "open";
  /** Only a new conversation helps. */
  isFull: boolean;
}

/** Answer of GET /api/dashboard/assistant. */
export interface StoredConversation extends ChatView {
  /** „Wird behalten, solange das Projekt besteht.“ */
  kept: string;
  /**
   * The office may read what is asked from now on (assistant/officeReads.ts):
   * the page says so all the time, and with each question that it did.
   */
  officeReads: boolean;
}

/** What the person sees of it, cards and all. */
export const messagesOf = (
  chat: Pick<StoredTalk, "messages" | "proposals" | "goneFiles">,
  now: number = Date.now()
): AssistantMessage[] =>
  transcriptOf(
    historyOf(chat),
    chat.proposals.map((entry) => proposalOf(entry, now)),
    new Set(chat.goneFiles)
  );

/** The conversation for the person it belongs to. */
export async function readChat(
  place: ChatPlace,
  now: number = Date.now()
): Promise<ChatView> {
  const chat = await read(place);
  if (!chat) return { messages: [], state: "ready", isFull: false };
  const history = historyOf(chat);
  return {
    messages: messagesOf(chat, now),
    state: isRunning(chat, now)
      ? "running"
      : isUnanswered(history)
        ? "open"
        : "ready",
    isFull: chat.contextTokens > MAX_CONTEXT_TOKENS,
  };
}

/**
 * For „Neues Gespräch“: takes the conversation away from whoever writes an
 * answer in it, so that nothing is added any more. Null: there is none.
 */
export async function takeOver(place: ChatPlace): Promise<StoredChat | null> {
  await connect();
  return AssistantChat.findOneAndUpdate(
    filterOf(place),
    {
      $set: {
        // `stop`: a question that comes right now waits until it is free.
        run: {
          id: randomUUID(),
          until: new Date(Date.now() + LOCK_MS),
          stop: true,
        },
      },
    },
    { new: true }
  ).lean<StoredChat>();
}

/** „Anhalten“: the answer that is being written notices within seconds. */
export async function stopChat(place: ChatPlace): Promise<void> {
  await connect();
  await AssistantChat.updateOne(
    { ...filterOf(place), run: { $ne: null } },
    { $set: { "run.stop": true } }
  );
}

/**
 * Stores what became of a card. "running" comes first and only once, so two
 * open windows cannot carry out the same card twice; its answer has the call
 * with the changes of the person in it. `problem` is a sentence for them.
 */
export async function decideProposal(
  place: ChatPlace,
  decision: ProposalDecision,
  now: number = Date.now(),
  /** In the sample project: this card is confirmed, but changes nothing. */
  isPractice: (action: ProposalDraft["action"]) => boolean = () => false
): Promise<{ proposal: AssistantProposal } | { problem: string }> {
  const chat = await read(place);
  const stored = chat?.proposals.find(({ id }) => id === decision.id);
  if (!stored) return { problem: "Diesen Vorschlag gibt es nicht mehr." };
  const current = proposalOf(stored, now);
  // A late answer of the browser is still an answer.
  const states =
    decision.to === "done" || decision.to === "failed"
      ? [stored.state]
      : [current.state];
  if (!states.some((state) => statesBefore(decision.to).includes(state))) {
    return { problem: "Das ist schon entschieden." };
  }

  const card: ProposalDraft = JSON.parse(stored.card);
  if (decision.to === "running") {
    const edited = applyEdits(card, decision.values);
    if ("error" in edited) return { problem: edited.error };
    Object.assign(card, edited);
    if (asksTwice(card) && !decision.confirmed) {
      return { problem: "Bitte noch einmal bestätigen." };
    }
  }
  const next: StoredProposal = {
    id: stored.id,
    card: JSON.stringify(card),
    state:
      decision.to === "running" && isPractice(card.action)
        ? "practised"
        : decision.to,
    reason: decision.reason ?? null,
    changedAt: new Date(now),
  };
  // Only if nobody was faster since we have read it.
  const { modifiedCount } = await AssistantChat.updateOne(
    {
      ...filterOf(place),
      proposals: {
        $elemMatch: {
          id: stored.id,
          state: stored.state,
          changedAt: stored.changedAt,
        },
      },
    },
    { $set: { "proposals.$": next } }
  );
  return modifiedCount
    ? { proposal: proposalOf(next, now) }
    : { problem: "Das ist schon entschieden." };
}

/** Thrown when the conversation was reset or taken over meanwhile. */
export class ChatLostError extends Error {
  constructor() {
    super("CHAT_LOST");
    this.name = "ChatLostError";
  }
}

export interface ChatStep {
  messages: HistoryMessage[];
  proposals?: AssistantProposal[];
  /** 0 or missing: unchanged. */
  contextTokens?: number;
  goneFiles?: string[];
  /** Claude knows now what became of the cards. */
  told?: boolean;
  /**
   * „Das Büro kann dieses Gespräch lesen“ stood above the question in these
   * messages.
   */
  noticed?: boolean;
}

/** A conversation while an answer is written; nobody else can add to it. */
export interface OpenChat {
  history: HistoryMessage[];
  /** What Claude has not heard yet: decided cards since the last question. */
  news: AssistantProposal[];
  nextProposal: number;
  goneFiles: string[];
  contextTokens: number;
  /** Adds at the end; throws a ChatLostError if it is no longer ours. */
  append(step: ChatStep): Promise<void>;
  /** Has the person pressed „Anhalten“? Also true if it was reset. */
  isStopped(): Promise<boolean>;
  close(): Promise<void>;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Takes the lock, or null if another answer is being written. */
async function lock(
  place: ChatPlace,
  keep: KeepRule
): Promise<[string, StoredChat] | null> {
  const now = new Date();
  const id = randomUUID();
  try {
    const chat = await AssistantChat.findOneAndUpdate(
      {
        ...filterOf(place),
        $or: [{ run: null }, { "run.until": { $lt: now } }],
      },
      {
        $set: {
          run: { id, until: new Date(now.getTime() + LOCK_MS), stop: false },
        },
        $setOnInsert: { lastAt: now, keep, expiresAt: expiresAtOf(keep, now) },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean<StoredChat>();
    return chat && [id, chat];
  } catch (error) {
    // There is one, but it is locked: the unique index stops a second.
    if ((error as { code?: number } | null)?.code === 11000) return null;
    throw error;
  }
}

/** Opens the conversation for an answer; null if one is being written. */
export async function openChat(place: ChatPlace): Promise<OpenChat | null> {
  await connect();
  const keep = await ruleFor(place.submitId);
  let locked = await lock(place, keep);
  for (let waited = 0; !locked && waited < STOP_WAIT_MS; waited += 500) {
    // After „Anhalten“ the person may ask the next question at once.
    if (!(await read(place))?.run?.stop) break;
    await wait(500);
    locked = await lock(place, keep);
  }
  if (!locked) return null;

  const [id, chat] = locked;
  const own = { ...filterOf(place), "run.id": id };
  const openedAt = Date.now();
  const toldUntil = new Date(chat.toldUntil).getTime();
  const history = historyOf(chat);
  let count = history.length;
  let title = chat.title ?? titleOf(history);
  // From before there was a search.
  let missingWords = chat.lastAt ? [] : wordsIn(history);
  return {
    history,
    news: chat.proposals
      .filter(({ changedAt }) => new Date(changedAt).getTime() > toldUntil)
      .map((entry) => proposalOf(entry, openedAt))
      .filter(({ state }) => state !== "open" && state !== "running"),
    nextProposal: chat.proposals.length + 1,
    goneFiles: chat.goneFiles,
    contextTokens: chat.contextTokens,

    async append({
      messages,
      proposals,
      contextTokens,
      goneFiles,
      told,
      noticed,
    }) {
      const now = new Date();
      title ??= titleOf(messages);
      const question = messages.findIndex(isQuestion);
      const stored: StoredProposal[] = (proposals ?? []).map(
        ({ id: proposalId, state, reason, ...card }) => ({
          id: proposalId,
          card: JSON.stringify(card),
          state,
          reason: reason ?? null,
          changedAt: now,
        })
      );
      const { matchedCount } = await AssistantChat.updateOne(own, {
        $push: {
          messages: {
            $each: messages.map((message) => JSON.stringify(message)),
          },
          proposals: { $each: stored },
          ...(noticed && question >= 0
            ? { noticed: { $each: [count + question] } }
            : {}),
        },
        $addToSet: {
          words: { $each: [...missingWords, ...wordsIn(messages)] },
        },
        $set: {
          "run.until": new Date(now.getTime() + LOCK_MS),
          title,
          lastAt: now,
          keep,
          expiresAt: expiresAtOf(keep, now),
          ...(contextTokens ? { contextTokens } : {}),
          ...(goneFiles ? { goneFiles } : {}),
          ...(told ? { toldUntil: new Date(openedAt) } : {}),
        },
      });
      if (!matchedCount) throw new ChatLostError();
      count += messages.length;
      missingWords = [];
    },

    async isStopped() {
      const current = await read(place);
      return !current || current.run?.id !== id || current.run.stop;
    },

    async close() {
      await AssistantChat.updateOne(own, { $set: { run: null } });
    },
  };
}
