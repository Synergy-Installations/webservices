/**
 * „Nachricht einfügen“ in „Neue Anfrage“: the office pastes a WhatsApp
 * message or an e-mail, Claude proposes values for the form, the office
 * checks them and saves as usual. Pure helpers for the server and the form;
 * the call to Claude is in readMessageDraft.ts.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import {
  isPhoneNumber,
  line,
  lines,
  MANUAL_SERVICE_OPTIONS,
  ManualSubmitSource,
} from "./manualSubmit";

/** What Claude read in a message. Empty ("" or []) if it is not there. */
export interface MessageDraft {
  firstName: string;
  lastName: string;
  title: string;
  /** Trimmed and lower-case, and it stands in the message. */
  email: string;
  phone: string;
  address: string;
  /** Only from MANUAL_SERVICE_OPTIONS, in that order. */
  services: string[];
  note: string;
  /** Null if the message does not show how it came. */
  source: ManualSubmitSource | null;
}

/** Enough for several pages of chat or a long exchange of e-mails. */
export const MAX_MESSAGE_LENGTH = 20_000;

/** Checks the pasted text ({ text }), or a German error for the form. */
export function parseMessageInput(
  body: unknown
): { text: string } | { error: string } {
  const text = (body as { text?: unknown } | null)?.text;
  if (typeof text !== "string" || !text.trim()) {
    return { error: "Bitte zuerst eine Nachricht einfügen." };
  }
  if (text.length > MAX_MESSAGE_LENGTH) {
    return {
      error:
        "Die Nachricht ist zu lang (höchstens 20.000 Zeichen). Bitte nur den wichtigen Teil einfügen.",
    };
  }
  return { text: text.trim() };
}

/** E-mail addresses of the firm are never the customer's. */
export type IsOwnAddress = (address: string) => boolean;

export const isOperatorAddress: IsOwnAddress = (address) =>
  address.endsWith("@synergie.cc");

const EMAIL_IN_TEXT =
  /[a-z0-9À-ɏ][a-z0-9À-ɏ._%+-]*@[a-z0-9À-ɏ.-]+\.[a-zÀ-ɏ]{2,}/gi;

/**
 * The e-mail addresses that stand in a text, each once and as the dashboard
 * stores them, without those of the firm.
 */
export function emailAddressesIn(
  text: string,
  isOwn: IsOwnAddress = isOperatorAddress
): string[] {
  const addresses = (text.match(EMAIL_IN_TEXT) ?? [])
    .map(normalizeEmailAddress)
    .filter((address): address is string => !!address && !isOwn(address));
  return Array.from(new Set(addresses));
}

const digitsOf = (value: string): string => value.replace(/\D/g, "");

/**
 * Claude's answer as values for the form. What must not be wrong is checked
 * against the message: an e-mail address counts only if it stands there
 * (whoever logs in with it sees the Anfrage), a phone number only if its
 * last digits do, however the number is written. Services count only from
 * the list; Claude may write them with other capitals.
 */
export function cleanMessageDraft(
  answer: unknown,
  text: string,
  isOwn?: IsOwnAddress
): MessageDraft {
  const raw = (answer && typeof answer === "object" ? answer : {}) as Record<
    string,
    unknown
  >;
  const email = normalizeEmailAddress(raw.email);
  // WhatsApp wraps numbers in invisible marks.
  const phone = line(raw.phone)
    .replace(/[^0-9+()/.\s-]/g, "")
    .trim();
  const picked = (Array.isArray(raw.services) ? raw.services : []).map(
    (service) => line(service).toLowerCase()
  );

  return {
    firstName: line(raw.firstName),
    lastName: line(raw.lastName),
    title: line(raw.title),
    email: email && emailAddressesIn(text, isOwn).includes(email) ? email : "",
    phone:
      isPhoneNumber(phone) && digitsOf(text).includes(digitsOf(phone).slice(-6))
        ? phone
        : "",
    address: lines(raw.address),
    services: MANUAL_SERVICE_OPTIONS.filter((option) =>
      picked.includes(option.toLowerCase())
    ),
    note: lines(raw.note),
    source:
      raw.source === "whatsapp" || raw.source === "email" ? raw.source : null,
  };
}
