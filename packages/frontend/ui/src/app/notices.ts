/** Unread messages as the server counts them, by Anfrage. */
export type UnreadCounts = Record<string, { chats: number; steps: number }>;

const countOf = (counts: UnreadCounts, submitId: string): number =>
  (counts[submitId]?.chats ?? 0) + (counts[submitId]?.steps ?? 0);

export const totalOf = (counts: UnreadCounts): number =>
  Object.keys(counts).reduce((sum, id) => sum + countOf(counts, id), 0);

/** Anfragen with more unread messages than before. */
export const risenIn = (before: UnreadCounts, now: UnreadCounts): string[] =>
  Object.keys(now).filter((id) => countOf(now, id) > countOf(before, id));

/**
 * What a computer shows about new messages, or nothing. Like the messages to
 * the phones without names and content (backend: push/notice.ts).
 */
export function messageNotice(before: UnreadCounts, now: UnreadCounts) {
  const submits = risenIn(before, now);
  if (!submits.length) return null;
  const isOne = submits.length === 1;
  return {
    title: isOne ? "Neue Nachricht" : "Neue Nachrichten",
    body: isOne
      ? "Neue Nachricht in einem Projekt"
      : `Neue Nachrichten in ${submits.length} Projekten`,
    link: `/at-AT/dashboard${isOne ? `/submits/${submits[0]}` : ""}`,
  };
}
