/**
 * Unread messages — pure, no database. A message counts for a person if it is
 * newer than the last time they opened the conversation (`messageReads`),
 * was written by somebody else and not taken back.
 */

/**
 * Older messages never count: nobody starts with hundreds of dots when the
 * function is switched on, and the query stays small.
 */
export const UNREAD_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export const unreadSince = (now: Date): Date =>
  new Date(now.getTime() - UNREAD_DAYS * DAY_MS);

/** Unread messages of one Anfrage. */
export interface UnreadCounts {
  /** In conversations (tab „Nachrichten“). */
  chats: number;
  /** In steps. */
  steps: number;
  /** By the id of the conversation or step. */
  places: Record<string, number>;
}

/** By the id of the Anfrage; without entry nothing is unread. */
export type UnreadBySubmit = Record<string, UnreadCounts>;

export interface UnreadMessage {
  submitId: unknown;
  /** Messages of a step have a `chatId` too, but no such conversation. */
  stepId?: unknown;
  chatId?: unknown;
  createdAt: Date | string;
}

export interface MessageRead {
  placeId: unknown;
  readAt: Date | string;
}

/** Where a message stands: its step, else its conversation. */
export const placeOf = (message: UnreadMessage): string =>
  String(message.stepId ?? message.chatId);

export function countUnread(
  messages: readonly UnreadMessage[],
  reads: readonly MessageRead[],
  /** Conversations and steps the person may read; null = all. */
  readable: ReadonlySet<string> | null
): UnreadBySubmit {
  const readAt = new Map(
    reads.map((read) => [
      String(read.placeId),
      new Date(read.readAt).getTime(),
    ])
  );
  const result: UnreadBySubmit = {};
  for (const message of messages) {
    const place = placeOf(message);
    if (readable && !readable.has(place)) continue;
    if (new Date(message.createdAt).getTime() <= (readAt.get(place) ?? 0)) {
      continue;
    }
    const counts = (result[String(message.submitId)] ??= {
      chats: 0,
      steps: 0,
      places: {},
    });
    counts[message.stepId ? "steps" : "chats"] += 1;
    counts.places[place] = (counts.places[place] ?? 0) + 1;
  }
  return result;
}

/**
 * Up to which message somebody has read: what the browser says, never later
 * than now, so messages to come still count.
 */
export function readUpTo(value: unknown, now: Date): Date | null {
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date > now ? now : date;
}

/** „3 neue Nachrichten“, for screen readers and titles. */
export const unreadLabel = (count: number): string =>
  count === 1 ? "1 neue Nachricht" : `${count} neue Nachrichten`;
