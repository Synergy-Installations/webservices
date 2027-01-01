/**
 * The mail about what is still needed — pure. One for everything that is
 * asked for at once.
 */
import type { MailContent } from "../helper/api/email/invitationMail";
import { buildDashboardMail, typed } from "../helper/api/email/mailLayout";
import {
  BEGINNINGS,
  HOW,
  type MailItem,
  type MailReason,
  requestEntry,
  SUBJECTS,
} from "./requestWords";

export function requestMail({
  items,
  reason,
  url,
  hasAccount,
}: {
  items: readonly MailItem[];
  reason: MailReason;
  url: string;
  hasAccount: boolean;
}): MailContent {
  return buildDashboardMail(({ t }) => ({
    subject: SUBJECTS[reason],
    paragraphs: [
      BEGINNINGS[reason],
      typed(items.map((item) => requestEntry(item, t)).join("\n")),
      HOW,
      ...(hasAccount
        ? []
        : [
            "Melden Sie sich beim ersten Mal bitte mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt.",
          ]),
    ],
    button: { label: "Ansehen und abgeben", url },
    footer: "Fragen? Antworten Sie einfach auf diese E-Mail.",
  }));
}
