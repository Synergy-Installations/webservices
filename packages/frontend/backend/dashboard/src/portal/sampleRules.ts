/** What works in the sample project of a company. Pure. */

export const NOT_IN_SAMPLE =
  "Im Beispielprojekt geht das nicht. Es ist nur zum Ansehen und Ausprobieren.";

/**
 * Parts of a project people can try out. Everything else is only for
 * reading: nothing invented may use up the number of an offer or an invoice,
 * take a day in the calendar or invite somebody.
 */
const TO_TRY: readonly string[] = [
  "steps",
  "chats",
  "messages",
  "vaults",
  "work-times",
  // Nobody is told of it: see `withoutMails`.
  "requests",
  "me",
];

/** `path` ends like „…/submits/<id>/steps/<id>“. */
export function mayTryInSample(method: string, path: string): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase())) return true;
  const part = /\/submits\/[^/]+\/([^/]+)/.exec(path)?.[1];
  return !!part && TO_TRY.includes(part);
}

/**
 * Does a card of the assistant stay within the sample project? Every other
 * one, asked for in its conversation, is only practised: an invented
 * appointment or offer would be a real one.
 */
export const staysInSample = (
  { method, path }: { method: string; path: string },
  sampleId: string
): boolean =>
  path.startsWith(`/api/dashboard/submits/${sampleId}/`) &&
  mayTryInSample(method, path);
