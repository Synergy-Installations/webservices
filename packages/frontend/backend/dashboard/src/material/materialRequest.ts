/**
 * „Preise bei Händlern anfragen“: one request per dealer, as a draft to
 * check, then as a mail or as text for a portal or the phone. Pure; the
 * database is in materialRequestStore.ts.
 *
 * A dealer never learns who the customer is: no name anywhere, and the place
 * of delivery only if somebody ticks it.
 */
import type { MailContent } from "../helper/api/email/invitationMail";
import { fillLine, plainText } from "../builder/textFormat";
import {
  buildDashboardMail,
  type OwnText,
} from "../helper/api/email/mailLayout";
import {
  isDocumentId,
  isObject,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { isCents, parseEuro } from "../platform/money";
import { parseProvenance } from "../platform/provenance";
import type { Release } from "../platform/release";
import { isKeyOf, OFFER_GROUPS, OfferGroup, Unit, UNITS } from "./groups";
import type { RequestChannel } from "./partner";

export interface RequestLine {
  id: string;
  /** Article the line stands for; null for free text. */
  articleId: string | null;
  name: string;
  quantity: number;
  unit: Unit;
  group: OfferGroup;
}

export interface RequestText {
  subject: string;
  /** Before the table. */
  intro: string;
  /** After the table. */
  outro: string;
  /** Postal code and town; "" as long as nobody ticked it. */
  place: string;
}

export interface RequestAnswer {
  /** Day of the answer, "YYYY-MM-DD". */
  asOf: string;
  note: string;
  /** Cents per unit by the id of the line; missing: not offered. */
  prices: Record<string, number>;
}

export interface MaterialRequest {
  _id: string;
  submitId: string;
  partnerId: string;
  partnerName: string;
  channel: RequestChannel;
  /** Address the mail goes to; "" for portal and phone. */
  email: string;
  /** Portal of the dealer, for the link next to the text. */
  link: string;
  phone: string;
  lines: RequestLine[];
  text: RequestText;
  release: Release;
  answer: RequestAnswer | null;
  revision: number;
  createdAt: Date | string;
}

export const REQUEST_LIMITS = {
  lines: 100,
  partners: 10,
  name: 240,
  subject: 160,
  text: 3_000,
  place: 160,
  note: 1_000,
  quantity: 1_000_000,
} as const;

export const REQUEST_STATUS = {
  draft: "Entwurf",
  released: "Freigegeben",
  sent: "Gesendet",
  answered: "Antwort da",
  withdrawn: "Zurückgezogen",
} as const;
export type RequestStatus = keyof typeof REQUEST_STATUS;

export const requestStatus = ({
  release,
  answer,
}: Pick<MaterialRequest, "release" | "answer">): RequestStatus =>
  answer ? "answered" : release.state;

/** What every request starts with; the office can change it. */
export const standardText = (lineCount: number): RequestText => ({
  subject: `Preisanfrage: ${lineCount === 1 ? "1 Position" : `${lineCount} Positionen`}`,
  intro:
    "wir bitten um Ihren besten Preis und die Lieferzeit für folgendes Material:",
  outro:
    "Bitte nennen Sie uns die Nettopreise je Einheit und wie lange sie gelten.",
  place: "",
});

/**
 * The same in the words of the company: what it wrote above and below the
 * list of the material.
 */
export function ownRequestText(
  { subject, body, common }: OwnText,
  lineCount: number
): RequestText {
  const values = {
    ...common,
    "material.anzahl":
      lineCount === 1 ? "1 Position" : `${lineCount} Positionen`,
  };
  const [before, ...after] = body.split(/\{\{\s*material\.liste\s*\}\}/);
  const { text } = REQUEST_LIMITS;
  return {
    subject: fillLine(subject, values).slice(0, REQUEST_LIMITS.subject),
    intro: plainText(before, values).slice(0, text),
    outro: plainText(after.join(""), values).slice(0, text),
    place: "",
  };
}

type Errors = Record<string, string>;

export function parseRequestLines(
  value: unknown
): { value: RequestLine[] } | { errors: Errors } {
  const rows = Array.isArray(value) ? value.filter(isObject) : [];
  const errors: Errors = {};
  if (!rows.length) errors.lines = "Bitte mindestens eine Zeile wählen.";
  if (rows.length > REQUEST_LIMITS.lines) {
    errors.lines = `Es sind höchstens ${REQUEST_LIMITS.lines} Zeilen möglich.`;
  }
  const ids = new Set<string>();
  const lines = rows
    .slice(0, REQUEST_LIMITS.lines)
    .map((row, index): RequestLine => {
      const place = `lines.${index}`;
      const id = readText(row.id);
      const name = readText(row.name);
      const quantity = readNumber(row.quantity);
      if (!/^[\w:-]{1,80}$/.test(id) || ids.has(id)) {
        errors[place] = "Diese Zeile bitte löschen und neu anlegen.";
      }
      ids.add(id);
      if (!name || name.length > REQUEST_LIMITS.name) {
        errors[`${place}.name`] = "Bitte eintragen, was gebraucht wird.";
      }
      if (
        quantity === null ||
        quantity <= 0 ||
        quantity > REQUEST_LIMITS.quantity
      ) {
        errors[`${place}.quantity`] = "Bitte eine Menge über 0 eintragen.";
      }
      return {
        id,
        articleId: isDocumentId(row.articleId) ? row.articleId : null,
        name,
        quantity: quantity ?? 0,
        unit: isKeyOf(UNITS, row.unit) ? row.unit : "piece",
        group: isKeyOf(OFFER_GROUPS, row.group) ? row.group : "material",
      };
    });
  return Object.keys(errors).length ? { errors } : { value: lines };
}

/** { lines, partnerIds } for new requests, one per dealer. */
export function parseNewRequests(
  body: unknown
):
  | { value: { lines: RequestLine[]; partnerIds: string[] } }
  | { errors: Errors } {
  const input = isObject(body) ? body : {};
  const lines = parseRequestLines(input.lines);
  const partnerIds = Array.from(
    new Set(
      (Array.isArray(input.partnerIds) ? input.partnerIds : []).filter(
        isDocumentId
      )
    )
  );
  const errors: Errors = "errors" in lines ? { ...lines.errors } : {};
  if (!partnerIds.length) {
    errors.partnerIds = "Bitte mindestens einen Händler wählen.";
  } else if (partnerIds.length > REQUEST_LIMITS.partners) {
    errors.partnerIds = `Es sind höchstens ${REQUEST_LIMITS.partners} Händler auf einmal möglich.`;
  }
  if ("errors" in lines || Object.keys(errors).length) return { errors };
  return { value: { lines: lines.value, partnerIds } };
}

/** { lines, text } of a draft. */
export function parseRequestDraft(
  body: unknown
): { value: { lines: RequestLine[]; text: RequestText } } | { errors: Errors } {
  const input = isObject(body) ? body : {};
  const raw = isObject(input.text) ? input.text : {};
  const lines = parseRequestLines(input.lines);
  const errors: Errors = "errors" in lines ? { ...lines.errors } : {};
  const text: RequestText = {
    subject: readText(raw.subject),
    intro: readText(raw.intro),
    outro: readText(raw.outro),
    place: readText(raw.place),
  };
  if (!text.subject) errors.subject = "Bitte einen Betreff eintragen.";
  for (const [field, maxLength] of [
    ["subject", REQUEST_LIMITS.subject],
    ["intro", REQUEST_LIMITS.text],
    ["outro", REQUEST_LIMITS.text],
    ["place", REQUEST_LIMITS.place],
  ] as const) {
    if (text[field].length > maxLength) {
      errors[field] = `Bitte höchstens ${maxLength} Zeichen.`;
    }
  }
  if ("errors" in lines || Object.keys(errors).length) return { errors };
  return { value: { lines: lines.value, text } };
}

const decimal = (value: number) => String(value).replace(".", ",");

type Sendable = Pick<MaterialRequest, "lines" | "text">;

const factsOf = ({ lines, text }: Sendable): [string, string][] => [
  ...lines.map((line, index): [string, string] => [
    `${index + 1}. ${line.name}`,
    `${decimal(line.quantity)} ${UNITS[line.unit]}`,
  ]),
  ...(text.place ? [["Lieferort", text.place] as [string, string]] : []),
];

export const buildRequestMail = (
  request: Sendable,
  /** Who asks. */
  companyName: string
): MailContent =>
  buildDashboardMail({
    subject: request.text.subject,
    paragraphs: [request.text.intro, request.text.outro].filter(Boolean),
    facts: factsOf(request),
    footer: `${companyName}. Antworten Sie bitte einfach auf diese E-Mail.`,
  });

/** The same as plain text, for a portal or a phone call. */
export const requestAsText = (request: Sendable): string =>
  [
    request.text.intro,
    factsOf(request)
      .map(([label, value]) => `${label}: ${value}`)
      .join("\n"),
    request.text.outro,
  ]
    .filter(Boolean)
    .join("\n\n");

/**
 * The names of the customer in what goes to a dealer: a slip that has to be
 * seen before the release.
 */
export function namesIn(
  request: Sendable,
  customer: { name: string; address: string }
): string[] {
  const content =
    requestAsText(request).toLowerCase() + request.text.subject.toLowerCase();
  const words = customer.name.split(/[\s,]+/).filter((word) => word.length > 3);
  const street = customer.address.split(/\r?\n|,/)[0]?.trim() ?? "";
  return [...words, ...(street.length > 5 ? [street] : [])].filter((word) =>
    content.includes(word.toLowerCase())
  );
}

/** { asOf, note, prices: { lineId: „12,50“ } } */
export function parseRequestAnswer(
  body: unknown,
  lines: readonly RequestLine[],
  today: string = todayInVienna()
): { value: RequestAnswer } | { errors: Errors } {
  const input = isObject(body) ? body : {};
  const raw = isObject(input.prices) ? input.prices : {};
  const errors: Errors = {};
  const prices: Record<string, number> = {};
  for (const { id } of lines) {
    const typed = raw[id];
    if (typeof typed !== "number" && readText(typed) === "") continue;
    const cents = isCents(typed) ? typed : parseEuro(typed);
    if (cents === null || cents <= 0) {
      errors[`prices.${id}`] =
        "Bitte einen Preis eintragen, zum Beispiel 12,50.";
    } else prices[id] = cents;
  }
  if (!Object.keys(prices).length && !Object.keys(errors).length) {
    errors.prices = "Bitte mindestens einen Preis eintragen.";
  }
  const note = readText(input.note);
  if (note.length > REQUEST_LIMITS.note) {
    errors.note = `Bitte höchstens ${REQUEST_LIMITS.note} Zeichen.`;
  }
  // Same rule for the day as for every price.
  const day = parseProvenance(
    { source: "Angebot", assumed: false, asOf: input.asOf },
    today
  );
  if ("error" in day) errors.asOf = day.error;
  if (Object.keys(errors).length || "error" in day) return { errors };
  return { value: { asOf: day.value.asOf, note, prices } };
}

/** „Angebot Musterhandel“: the source of prices from an answer. */
export const answerSource = (partnerName: string): string =>
  `Angebot ${partnerName}`.slice(0, 200);

export interface ComparedLine {
  line: RequestLine;
  /** By the id of the request; missing: no price. */
  offers: { requestId: string; partnerName: string; cents: number }[];
  /** The request with the lowest price. */
  bestRequestId: string | null;
}

/** The answers side by side: same line, one price per dealer. */
export function compareAnswers(
  requests: readonly MaterialRequest[]
): ComparedLine[] {
  const compared = new Map<string, ComparedLine>();
  for (const request of requests) {
    if (!request.answer) continue;
    for (const line of request.lines) {
      const cents = request.answer.prices[line.id];
      if (cents === undefined) continue;
      // The office may have changed quantity or name for one dealer.
      const key = `${line.name.toLowerCase()}|${line.unit}|${line.quantity}`;
      const entry = compared.get(key) ?? {
        line,
        offers: [],
        bestRequestId: null,
      };
      entry.offers.push({
        requestId: request._id,
        partnerName: request.partnerName,
        cents,
      });
      compared.set(key, entry);
    }
  }
  return Array.from(compared.values()).map((entry) => {
    const offers = [...entry.offers].sort((a, b) => a.cents - b.cents);
    return {
      ...entry,
      offers,
      bestRequestId: offers.length > 1 ? offers[0].requestId : null,
    };
  });
}
