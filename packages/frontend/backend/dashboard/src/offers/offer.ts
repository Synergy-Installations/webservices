/**
 * An offer: what is in it, which state it is in and what may be done with
 * it. Pure; the database is in offerStore.ts.
 *
 * Every version (Fassung) is a document of its own. The versions of an offer
 * share `seriesId` and, from the first release on, the number.
 */
import { isKeyOf, OFFER_GROUPS, OfferGroup, UNITS } from "../material/groups";
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { isCents, parseEuro, parseTax, Tax } from "../platform/money";
import { parseProvenance, Provenance } from "../platform/provenance";
import type { Release } from "../platform/release";
import { SERVICE_LIMITS } from "../services/definition";
import { servicesOf, type SubmitService } from "../services/ofProject";
import {
  CalculationInput,
  isLineId,
  OFFER_VARIANTS,
  OfferVariant,
  readCalculationInput,
} from "./calculation";
import { CUSTOMER_TYPES, CustomerType } from "./calculationValues";
import { lineName, OfferLine, offerTotals, unitPriceOf } from "./lines";
import type { PriceCheckResult } from "./priceCheck";

export const OFFER_KINDS = {
  estimate: "Richtwert",
  detail: "Detailangebot",
} as const;
export type OfferKind = keyof typeof OFFER_KINDS;

export const OFFER_TEXTS = {
  intro: { label: "Einleitung", maxLength: 3_000 },
  service: { label: "Leistung", maxLength: 6_000 },
  excluded: { label: "Nicht enthalten", maxLength: 3_000 },
  assumptions: { label: "Annahmen", maxLength: 3_000 },
  payment: { label: "Zahlung", maxLength: 1_500 },
} as const;
export type OfferTextKey = keyof typeof OFFER_TEXTS;
export type OfferTexts = Record<OfferTextKey, string>;
export const OFFER_TEXT_KEYS = Object.keys(OFFER_TEXTS) as OfferTextKey[];

export const OFFER_LIMITS = {
  title: 160,
  recipient: 500,
  description: 300,
  type: 300,
  lines: 200,
  internalNote: 3_000,
  questions: 20,
  question: 400,
  tolerancePercent: 50,
  quantity: 1_000_000,
  percent: 500,
} as const;

export interface OfferContent {
  title: string;
  kind: OfferKind;
  /** „unverbindlich, ± x %“; only for a Richtwert. */
  tolerancePercent: number | null;
  variant: OfferVariant;
  customerType: CustomerType;
  /** Name and address on the paper, one per line. */
  recipient: string;
  texts: OfferTexts;
  /** Last day it can be accepted, "YYYY-MM-DD". */
  validUntil: string;
  tax: Tax;
  lines: OfferLine[];

  // Only for the office from here on (see customerView.ts).
  internalNote: string;
  /** What the customer still has to tell us. */
  openQuestions: string[];
  /** What the calculation was made with; null: written by hand. */
  calculation: CalculationInput | null;
  /** The texts are from Claude, and nobody has checked them yet. */
  textsFromClaude: boolean;

  /**
   * What the offer is about, in its order; missing for Photovoltaik alone.
   * From two on it has a heading and a sum for each.
   */
  services?: SubmitService[];
}

export type OfferErrors = Record<string, string>;

const EMPTY_TEXTS = Object.fromEntries(
  OFFER_TEXT_KEYS.map((key) => [key, ""])
) as OfferTexts;

export const emptyContent = (
  start: Partial<Omit<OfferContent, "texts">> &
    Pick<OfferContent, "validUntil"> & { texts?: Partial<OfferTexts> }
): OfferContent => ({
  title: "Angebot",
  kind: "detail",
  tolerancePercent: null,
  variant: "complete",
  customerType: "private",
  recipient: "",
  tax: { rate: 20 },
  lines: [],
  internalNote: "",
  openQuestions: [],
  calculation: null,
  textsFromClaude: false,
  ...start,
  texts: { ...EMPTY_TEXTS, ...start.texts },
});

/** „In 30 Tagen“ as a day. */
export function dayAfter(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Checking what the editor sends                                       */
/* ------------------------------------------------------------------ */

const BY_HAND = "Von Hand eingetragen";

/** money.ts throws above its limit; a slip must not get that far. */
function isCountable(lines: readonly OfferLine[]): boolean {
  try {
    offerTotals(
      lines.map((line) => ({ ...line, optional: false })),
      { rate: 20 }
    );
    return true;
  } catch {
    return false;
  }
}

function parseLine(
  raw: Record<string, unknown>,
  place: string,
  errors: OfferErrors,
  today: string,
  services: readonly SubmitService[]
): OfferLine {
  const isBlank = (value: unknown) =>
    typeof value !== "number" && readText(value) === "";
  /** An amount in cents, or typed in Euro. */
  const cents = (field: string, value: unknown): number | null => {
    if (isBlank(value)) return null;
    const read = isCents(value) ? value : parseEuro(value);
    if (read === null) {
      errors[`${place}.${field}`] =
        "Bitte einen Betrag eintragen, zum Beispiel 120,50.";
    }
    return read;
  };

  const description = readText(raw.description);
  const type = readText(raw.type);
  if (!description) {
    errors[`${place}.description`] = "Bitte eintragen, was das ist.";
  } else if (description.length > OFFER_LIMITS.description) {
    errors[`${place}.description`] =
      `Bitte höchstens ${OFFER_LIMITS.description} Zeichen.`;
  }
  if (type.length > OFFER_LIMITS.type) {
    errors[`${place}.type`] = `Bitte höchstens ${OFFER_LIMITS.type} Zeichen.`;
  }
  if (!isKeyOf(OFFER_GROUPS, raw.group)) {
    errors[`${place}.group`] = "Bitte einen Teil des Angebots wählen.";
  }
  if (!isKeyOf(UNITS, raw.unit)) {
    errors[`${place}.unit`] = "Bitte eine Einheit wählen.";
  }
  const typedQuantity = readNumber(raw.quantity);
  const quantity =
    typedQuantity === null ? null : Number(typedQuantity.toFixed(3));
  if (quantity === null || quantity <= 0 || quantity > OFFER_LIMITS.quantity) {
    errors[`${place}.quantity`] = "Bitte eine Menge über 0 eintragen.";
  }

  const purchaseCents = cents("purchaseCents", raw.purchaseCents);
  if (purchaseCents !== null && purchaseCents < 0) {
    errors[`${place}.purchaseCents`] = "Der Einkaufspreis ist unter 0.";
  }
  let markupPercent: number | null = null;
  // A purchase price without Aufschlag belongs to a price typed by hand.
  if (purchaseCents !== null && !isBlank(raw.markupPercent)) {
    const percent = readNumber(raw.markupPercent);
    if (percent === null || percent < 0 || percent > OFFER_LIMITS.percent) {
      errors[`${place}.markupPercent`] = "Bitte eine Zahl eintragen.";
    } else markupPercent = percent;
  }
  // The price is always calculated here, whatever the browser sent.
  const unitCents = unitPriceOf({
    purchaseCents,
    markupPercent,
    unitCents: cents("unitCents", raw.unitCents),
  });

  let price: Provenance | null = null;
  if (unitCents !== null || purchaseCents !== null) {
    if (isObject(raw.price)) {
      const provenance = parseProvenance(raw.price, today);
      if ("error" in provenance) errors[`${place}.price`] = provenance.error;
      else price = provenance.value;
    } else {
      price = { source: BY_HAND, assumed: false, asOf: today };
    }
  }

  return {
    id: raw.id as string,
    group: isKeyOf(OFFER_GROUPS, raw.group)
      ? (raw.group as OfferGroup)
      : "material",
    description,
    type,
    quantity: quantity ?? 0,
    unit: isKeyOf(UNITS, raw.unit) ? raw.unit : "piece",
    optional: raw.optional === true,
    articleId: isDocumentId(raw.articleId) ? raw.articleId : null,
    purchaseCents,
    markupPercent,
    unitCents,
    price,
    fromClaude: raw.fromClaude === true,
    ...(services.some(({ key }) => key === raw.service)
      ? { service: raw.service as string }
      : {}),
  };
}

/**
 * The checked content, or a sentence for each wrong field („lines.2.quantity“).
 * Half a draft can be saved: what is missing for the release says
 * `releaseProblems`.
 */
export function parseOfferContent(
  body: unknown,
  today: string = todayInVienna()
): { value: OfferContent } | { errors: OfferErrors } {
  const input = isObject(body) ? body : {};
  const errors: OfferErrors = {};
  const limited = (field: string, value: unknown, maxLength: number) => {
    const text = readText(value);
    if (text.length > maxLength) {
      errors[field] = `Bitte höchstens ${maxLength} Zeichen.`;
    }
    return text;
  };

  const title = limited("title", input.title, OFFER_LIMITS.title);
  if (!title) errors.title = "Bitte einen Titel eintragen.";
  if (!isKeyOf(OFFER_KINDS, input.kind)) {
    errors.kind = "Bitte Richtwert oder Detailangebot wählen.";
  }
  let tolerancePercent: number | null = null;
  if (input.kind === "estimate") {
    tolerancePercent = readNumber(input.tolerancePercent);
    if (
      tolerancePercent === null ||
      tolerancePercent <= 0 ||
      tolerancePercent > OFFER_LIMITS.tolerancePercent
    ) {
      errors.tolerancePercent = `Bitte eine Zahl bis ${OFFER_LIMITS.tolerancePercent} eintragen.`;
    }
  }
  if (!isKeyOf(OFFER_VARIANTS, input.variant)) {
    errors.variant = "Bitte wählen, was angeboten wird.";
  }
  if (!isDayKey(input.validUntil)) {
    errors.validUntil = "Bitte den Tag eintragen, bis zu dem es gilt.";
  }
  const tax = parseTax(input.tax);
  if ("error" in tax) errors.tax = tax.error;

  const rawTexts = isObject(input.texts) ? input.texts : {};
  const texts = { ...EMPTY_TEXTS };
  for (const key of OFFER_TEXT_KEYS) {
    texts[key] = limited(
      `texts.${key}`,
      rawTexts[key],
      OFFER_TEXTS[key].maxLength
    );
  }

  const rawLines = Array.isArray(input.lines)
    ? input.lines.filter(isObject)
    : [];
  if (rawLines.length > OFFER_LIMITS.lines) {
    errors.lines = `Es sind höchstens ${OFFER_LIMITS.lines} Zeilen möglich.`;
  }
  const ids = new Set<string>();
  const services = servicesOf(input)
    .map(({ key, name }) => ({
      key,
      name: name.slice(0, SERVICE_LIMITS.name),
    }))
    .slice(0, SERVICE_LIMITS.services);
  const lines = rawLines.slice(0, OFFER_LIMITS.lines).map((raw, index) => {
    const place = `lines.${index}`;
    if (!isLineId(raw.id) || ids.has(raw.id)) {
      errors[place] = "Diese Zeile bitte löschen und neu anlegen.";
    } else ids.add(raw.id);
    return parseLine(raw, place, errors, today, services);
  });
  if (!errors.lines && !isCountable(lines)) {
    errors.lines = "Ein Betrag ist zu groß.";
  }

  const openQuestions = (
    Array.isArray(input.openQuestions) ? input.openQuestions : []
  )
    .map(readText)
    .filter(Boolean)
    .slice(0, OFFER_LIMITS.questions);
  if (openQuestions.some((text) => text.length > OFFER_LIMITS.question)) {
    errors.openQuestions = `Eine Frage darf höchstens ${OFFER_LIMITS.question} Zeichen haben.`;
  }
  const recipient = limited(
    "recipient",
    input.recipient,
    OFFER_LIMITS.recipient
  );
  const internalNote = limited(
    "internalNote",
    input.internalNote,
    OFFER_LIMITS.internalNote
  );

  if (Object.keys(errors).length || !("tax" in tax)) return { errors };
  return {
    value: {
      title,
      kind: input.kind as OfferKind,
      tolerancePercent,
      variant: input.variant as OfferVariant,
      customerType: isKeyOf(CUSTOMER_TYPES, input.customerType)
        ? input.customerType
        : "private",
      recipient,
      texts,
      validUntil: input.validUntil as string,
      tax: tax.tax,
      lines,
      internalNote,
      openQuestions,
      calculation: isObject(input.calculation)
        ? readCalculationInput(input.calculation).input
        : null,
      textsFromClaude: input.textsFromClaude === true,
      ...(services.length ? { services } : {}),
    },
  };
}

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

/** What the customer said, online or to the office. */
export interface OfferAnswer {
  accepted: boolean;
  /** Who said it, as typed. */
  name: string;
  /** Only for a refusal, or how the office heard of it. */
  reason: string;
  at: Date | string;
  /** In the dashboard by the customer, or entered by the office. */
  online: boolean;
  version: number;
  /** Mongo id of the user who entered it. */
  byUserId: string;
}

export interface OfferPdf {
  assetId: string;
  filePath: string;
  name: string;
}

/** An offer as the office gets it. */
export interface Offer {
  _id: string;
  submitId: string;
  seriesId: string;
  /** Null until the first release. */
  number: string | null;
  release: Release;
  content: OfferContent;
  /** Counter-calculation as it was at the release. */
  priceCheck: PriceCheckResult | null;
  /** Someone set it aside. */
  onHoldSince: Date | string | null;
  answer: OfferAnswer | null;
  pdf: OfferPdf | null;
  /** Address the mail went to; null: not sent by mail. */
  sentTo: string | null;
  /** Counts up with every save; a save with an old number is refused. */
  revision: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export const OFFER_STATUS = {
  draft: "Entwurf",
  released: "Freigegeben",
  sent: "Gesendet",
  onHold: "Auf Eis",
  expired: "Abgelaufen",
  accepted: "Angenommen",
  declined: "Abgelehnt",
  withdrawn: "Zurückgezogen",
} as const;
export type OfferStatus = keyof typeof OFFER_STATUS;

type StateOf = Pick<Offer, "release" | "answer" | "onHoldSince"> & {
  content: Pick<OfferContent, "validUntil">;
};

export function offerStatus(
  { release, answer, onHoldSince, content }: StateOf,
  today: string = todayInVienna()
): OfferStatus {
  if (answer) return answer.accepted ? "accepted" : "declined";
  if (release.state === "withdrawn") return "withdrawn";
  if (onHoldSince) return "onHold";
  if (release.state === "draft") return "draft";
  // Valid until the end of that day.
  if (content.validUntil < today) return "expired";
  return release.state;
}

/** Still needs something from us or the customer. */
export const isOpenStatus = (status: OfferStatus): boolean =>
  !["accepted", "declined", "withdrawn"].includes(status);

/** Released and not taken back: it is out of the house. */
export const isReleased = ({ release }: Pick<Offer, "release">): boolean =>
  release.state === "released" || release.state === "sent";

/** „Angebot 2027-004, Fassung 2“ */
export const offerName = ({
  number,
  release,
}: Pick<Offer, "number" | "release">): string =>
  `Angebot ${number ?? "(Entwurf)"}${release.version > 1 ? `, Fassung ${release.version}` : ""}`;

/** What has to be done before the offer can be released, in words. */
export function releaseProblems(
  content: OfferContent,
  today: string = todayInVienna()
): string[] {
  const problems: string[] = [];
  const named = (lines: OfferLine[]) =>
    lines
      .slice(0, 3)
      .map((line) => `„${lineName(line)}“`)
      .join(", ") + (lines.length > 3 ? " …" : "");
  if (!content.lines.some((line) => !line.optional)) {
    problems.push("Es gibt noch keine Zeile, die zählt.");
  }
  const withoutPrice = content.lines.filter((line) => line.unitCents === null);
  if (withoutPrice.length) {
    problems.push(`Preis fehlt: ${named(withoutPrice)}.`);
  }
  const unchecked = content.lines.filter((line) => line.fromClaude);
  if (unchecked.length) {
    problems.push(
      `Von Claude vorgeschlagen, noch nicht geprüft: ${named(unchecked)}.`
    );
  }
  if (content.textsFromClaude) {
    problems.push("Die Texte sind von Claude und noch nicht geprüft.");
  }
  if (!content.recipient) problems.push("Name und Adresse des Kunden fehlen.");
  if (content.validUntil < today) {
    problems.push(
      `„Gültig bis“ ist schon vorbei (${formatDay(content.validUntil)}).`
    );
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* The answer of the customer                                           */
/* ------------------------------------------------------------------ */

export const ANSWER_LIMITS = { name: 160, reason: 1_000 } as const;

/**
 * Can the customer accept or refuse it online? Only a Detailangebot is an
 * offer in the sense of the law; a Richtwert says itself that it is not
 * binding.
 */
export const canAnswerOnline = (
  offer: StateOf & { content: Pick<OfferContent, "kind" | "validUntil"> },
  today: string = todayInVienna()
): boolean =>
  offer.content.kind === "detail" &&
  ["released", "sent"].includes(offerStatus(offer, today));

export interface AnswerInput {
  accepted: boolean;
  name: string;
  reason: string;
  /** The version the customer has seen. */
  version: number;
}

export function parseAnswer(
  body: unknown,
  /** The customer has to confirm that an acceptance is binding. */
  { online }: { online: boolean }
): { value: AnswerInput } | { errors: OfferErrors } {
  const input = isObject(body) ? body : {};
  const errors: OfferErrors = {};
  const name = readText(input.name);
  const reason = readText(input.reason);
  if (typeof input.accepted !== "boolean") {
    errors.accepted = "Bitte „Annehmen“ oder „Ablehnen“ wählen.";
  }
  if (!name) errors.name = "Bitte den Namen eintragen.";
  else if (name.length > ANSWER_LIMITS.name) {
    errors.name = `Bitte höchstens ${ANSWER_LIMITS.name} Zeichen.`;
  }
  if (reason.length > ANSWER_LIMITS.reason) {
    errors.reason = `Bitte höchstens ${ANSWER_LIMITS.reason} Zeichen.`;
  }
  if (online && input.accepted === true && input.binding !== true) {
    errors.binding = "Bitte bestätigen, dass die Annahme verbindlich ist.";
  }
  if (!Number.isInteger(input.version)) {
    errors.version = "Bitte die Seite neu laden.";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      accepted: input.accepted as boolean,
      name,
      reason,
      version: input.version as number,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Number                                                               */
/* ------------------------------------------------------------------ */

/** „2027-004“ */
export const formatOfferNumber = (year: string, count: number): string =>
  `${year}-${String(count).padStart(3, "0")}`;

/** Each year starts again with 1; the year is the one in Austria. */
export const offerYear = (now: Date): string => todayInVienna(now).slice(0, 4);

/* ------------------------------------------------------------------ */
/* What needs attention                                                 */
/* ------------------------------------------------------------------ */

export const ATTENTION = {
  notSent: "Freigegeben, aber noch nicht gesendet",
  expiresSoon: "Läuft bald ab",
  expired: "Abgelaufen, ohne Antwort",
  oldPrice: "Alter Preis im Entwurf",
  missingPrice: "Preis fehlt",
} as const;
export type Attention = keyof typeof ATTENTION;

const EXPIRES_SOON_DAYS = 7;

/** Shown in the list of offers; the Wochencheck can use the same. */
export function offerAttention(
  offer: Offer,
  {
    today = todayInVienna(),
    maxAgeDays,
  }: { today?: string; maxAgeDays: number }
): Attention[] {
  const status = offerStatus(offer, today);
  const found: Attention[] = [];
  if (status === "released") found.push("notSent");
  if (status === "expired") found.push("expired");
  if (
    (status === "released" || status === "sent") &&
    offer.content.validUntil <= dayAfter(today, EXPIRES_SOON_DAYS)
  ) {
    found.push("expiresSoon");
  }
  if (status === "draft") {
    const { lines } = offer.content;
    if (lines.some((line) => line.unitCents === null)) {
      found.push("missingPrice");
    }
    if (
      lines.some(
        ({ price }) => price && price.asOf < dayAfter(today, -maxAgeDays)
      )
    ) {
      found.push("oldPrice");
    }
  }
  return found;
}
