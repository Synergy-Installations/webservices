type DateLike = string | number | Date;

/** One calendar day of a conversation, with its messages in their order. */
export interface MessageDay<T> {
  key: string;
  label: string;
  messages: T[];
}

const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

/** „Heute“, „Gestern“, otherwise the date — with the year if it is another one. */
export function dayLabel(value: DateLike, now: Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  if (dayKey(date) === dayKey(now)) return "Heute";
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  );
  if (dayKey(date) === dayKey(yesterday)) return "Gestern";
  return date.toLocaleDateString("de-AT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
}

export function messageTime(value: DateLike): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("de-AT", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Cuts the messages where the day changes, without changing their order —
 * the server sends them oldest first.
 */
export function groupByDay<T extends { createdAt: DateLike }>(
  messages: readonly T[],
  now: Date
): MessageDay<T>[] {
  const days: MessageDay<T>[] = [];
  let lastDay: string | null = null;
  for (const message of messages) {
    const day = dayKey(new Date(message.createdAt));
    if (day !== lastDay) {
      days.push({
        key: `${day}-${days.length}`,
        label: dayLabel(message.createdAt, now),
        messages: [],
      });
      lastDay = day;
    }
    days[days.length - 1].messages.push(message);
  }
  return days;
}
