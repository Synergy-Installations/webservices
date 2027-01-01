/**
 * The mail with an invoice, a reminder or a Mahnung. Pure. The words are in
 * builder/texts.ts; amount, account and purpose always stand below them.
 */
import type { TextKey } from "../builder/texts";
import type { MailContent } from "../helper/api/email/invitationMail";
import { buildOwnMail, type OwnText } from "../helper/api/email/mailLayout";
import { type Company, formatIban } from "../platform/company";
import { formatDay } from "../platform/inputs";
import { formatCents } from "../platform/money";
import type { Invoice } from "./invoice";
import type { Balance, LetterKind } from "./payments";

export const LETTER_TEXTS = {
  invoice: "invoiceMail",
  reminder: "paymentReminder",
  first: "firstDunning",
  second: "secondDunning",
} as const satisfies Record<LetterKind, TextKey>;

export interface LetterInput {
  kind: LetterKind;
  invoice: Pick<Invoice, "number" | "issuedOn" | "isImported"> & {
    content: Pick<Invoice["content"], "title" | "recipient">;
  };
  /** Before this letter. */
  balance: Pick<
    Balance,
    "owedCents" | "chargeCents" | "paidCents" | "openCents" | "dueDay"
  >;
  /** Spesen that come with this letter. */
  chargeCents: number;
  /** The new last day to pay; null: as on the invoice. */
  termDay: string | null;
  account: Pick<Company, "iban" | "bic">;
}

export function letterMail(
  {
    kind,
    invoice: { number, issuedOn, content, isImported },
    balance,
    chargeCents,
    termDay,
    account,
  }: LetterInput,
  words: OwnText
): MailContent {
  const open = balance.openCents + (balance.openCents ? chargeCents : 0);
  const until = termDay ?? balance.dueDay;
  const charges = balance.chargeCents + chargeCents;
  const day = issuedOn ? formatDay(issuedOn) : "";
  return buildOwnMail(
    words,
    {
      "kunde.name": content.recipient.split("\n")[0],
      "rechnung.nummer": number,
      "rechnung.titel": content.title,
      "rechnung.datum": day,
      "zahlung.betrag": formatCents(open),
      "zahlung.bis": until && formatDay(until),
    },
    {
      facts: [
        ["Rechnung", [number, day && `vom ${day}`].filter(Boolean).join(" ")],
        ...(kind !== "invoice" || balance.paidCents > 0
          ? [["Rechnungsbetrag", formatCents(balance.owedCents)] as const]
          : []),
        ...(balance.paidCents > 0
          ? [["Schon bezahlt", formatCents(balance.paidCents)] as const]
          : []),
        ...(charges > 0 ? [["Mahnspesen", formatCents(charges)] as const] : []),
        ["Zu zahlen", formatCents(open)],
        ...(open > 0
          ? [
              ...(until ? [["Bis", formatDay(until)] as const] : []),
              ...(account.iban
                ? [["Konto", formatIban(account.iban)] as const]
                : []),
              ...(account.iban && account.bic
                ? [["BIC", account.bic] as const]
                : []),
              ...(number ? [["Verwendungszweck", number] as const] : []),
            ]
          : []),
      ],
      footer: isImported
        ? "Die Rechnung selbst haben Sie schon bekommen."
        : "Die Rechnung ist als PDF angehängt.",
    }
  );
}
