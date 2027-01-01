/**
 * The words about what is still needed: in the mail, and in the window of
 * the office before it is sent. Pure, for the server and the browser.
 */
import { asWritten, type Translate } from "../language/translate";
import { formatDay } from "../platform/inputs";
import type { RequestInput } from "./request";

export type MailReason =
  /** Asked for the first time. */
  | "asked"
  /** „Nochmal nötig“ */
  | "again"
  /** The deadline is near. */
  | "soon"
  /** It is over, or nobody has answered for some time. */
  | "late";

export type MailItem = Pick<RequestInput, "title" | "hint" | "dueDate"> & {
  /** False: it goes on without it. Missing: needed. */
  isRequired?: boolean;
  /** Why it is needed again. */
  reason?: string;
};

export const SUBJECTS: Record<MailReason, string> = {
  asked: "Wir brauchen noch etwas von Ihnen",
  again: "Bitte noch einmal: Uns fehlt noch etwas",
  soon: "Erinnerung: Bitte denken Sie noch daran",
  late: "Erinnerung: Uns fehlt noch etwas von Ihnen",
};

export const BEGINNINGS: Record<MailReason, string> = {
  asked: "damit es bei Ihrem Projekt weitergeht, brauchen wir noch:",
  again:
    "danke, es ist bei uns angekommen. Das brauchen wir bitte noch einmal:",
  soon: "bald ist es so weit. Das brauchen wir noch für Ihr Projekt:",
  late: "für Ihr Projekt fehlt uns noch:",
};

export const requestEntry = (
  { title, hint, dueDate, isRequired, reason }: MailItem,
  t: Translate
): string => {
  const notes = [
    ...(isRequired === false ? [t("freiwillig")] : []),
    ...(dueDate ? [t(`bitte bis ${formatDay(dueDate)}`)] : []),
  ];
  return [
    `– ${title}${notes.length ? ` (${notes.join(", ")})` : ""}`,
    ...[reason || hint].filter(Boolean).map((text) => `  ${text}`),
  ].join("\n");
};

export const HOW =
  "Am einfachsten geht es mit dem Handy: Tippen Sie auf den Knopf, melden Sie sich an und geben Sie es gleich ab.";

/** What the recipient reads, without greeting and button. */
export function requestWords(
  items: readonly MailItem[],
  reason: MailReason,
  t: Translate = asWritten
): { subject: string; text: string } {
  return {
    subject: t(SUBJECTS[reason]),
    text: [
      t(BEGINNINGS[reason]),
      items.map((item) => requestEntry(item, t)).join("\n"),
      t(HOW),
    ].join("\n\n"),
  };
}
