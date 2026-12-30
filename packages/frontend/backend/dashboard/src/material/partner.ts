/**
 * Partners: dealers, Subfirmen and others — names and checks, pure. The model
 * is db/models/partner.ts. Only the office works with them (`canSeePrices`).
 */
import {
  isEmail,
  isObject,
  isWebAddress,
  omitFields,
  readText,
} from "../platform/inputs";
import { GOODS_GROUPS, GoodsGroup, isKeyOf, knownKeys } from "./groups";

export const PARTNER_KINDS = {
  dealer: "Händler",
  subcontractor: "Subfirma",
  other: "Sonstige",
} as const;
export type PartnerKind = keyof typeof PARTNER_KINDS;

/** How they want to be asked for prices. */
export const REQUEST_CHANNELS = {
  email: "E-Mail",
  portal: "Portal",
  phone: "Telefon",
} as const;
export type RequestChannel = keyof typeof REQUEST_CHANNELS;

export const RELIABILITY = {
  good: "Sehr verlässlich",
  medium: "Meistens verlässlich",
  poor: "Aufpassen",
} as const;
export type Reliability = keyof typeof RELIABILITY;

export const PARTNER_LIMITS = {
  name: 160,
  contactName: 160,
  email: 160,
  phone: 60,
  link: 500,
  note: 2000,
} as const;

export interface PartnerInput {
  kind: PartnerKind;
  name: string;
  goodsGroups: GoodsGroup[];
  requestChannel: RequestChannel;
  contactName: string;
  email: string;
  phone: string;
  /** Portal or website. */
  link: string;
  /** Office only. */
  note: string;
  /** Office only; null: nobody has said yet. */
  reliability: Reliability | null;
  /** Not offered any more, but still there for old offers. */
  active: boolean;
}

export type PartnerErrors = Partial<Record<keyof PartnerInput, string>>;

/** The checked partner, or a German sentence for each field that is wrong. */
export function parsePartner(
  body: unknown
): { value: PartnerInput } | { errors: PartnerErrors } {
  const input = isObject(body) ? body : {};
  const errors: PartnerErrors = {};
  const texts = {} as Record<keyof typeof PARTNER_LIMITS, string>;
  for (const field of Object.keys(
    PARTNER_LIMITS
  ) as (keyof typeof PARTNER_LIMITS)[]) {
    texts[field] = readText(input[field]);
    if (texts[field].length > PARTNER_LIMITS[field]) {
      errors[field] = `Bitte höchstens ${PARTNER_LIMITS[field]} Zeichen.`;
    }
  }
  if (!texts.name) errors.name = "Bitte den Namen eintragen.";
  if (!isKeyOf(PARTNER_KINDS, input.kind)) {
    errors.kind = "Bitte Händler, Subfirma oder Sonstige wählen.";
  }
  if (!isKeyOf(REQUEST_CHANNELS, input.requestChannel)) {
    errors.requestChannel = "Bitte wählen, wie Sie dort anfragen.";
  }
  if (texts.email && !isEmail(texts.email)) {
    errors.email = "Das ist keine richtige E-Mail-Adresse.";
  } else if (input.requestChannel === "email" && !texts.email) {
    errors.email = "Für Anfragen per E-Mail bitte die Adresse eintragen.";
  }
  if (texts.link && !isWebAddress(texts.link)) {
    errors.link = "Das ist keine richtige Internetadresse.";
  }
  const reliability = input.reliability || null;
  if (reliability !== null && !isKeyOf(RELIABILITY, reliability)) {
    errors.reliability = "Bitte einen Eintrag aus der Liste wählen.";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      ...texts,
      kind: input.kind as PartnerKind,
      requestChannel: input.requestChannel as RequestChannel,
      goodsGroups: knownKeys(GOODS_GROUPS, input.goodsGroups),
      reliability: reliability as Reliability | null,
      active: input.active !== false,
    },
  };
}

/** What stays in the office, whoever else may see a partner. */
const OFFICE_FIELDS = ["note", "reliability"] as const;

/** A partner without what only the office may read. */
export const withoutOfficeFields = <T extends object>(partner: T) =>
  omitFields(partner, OFFICE_FIELDS);
