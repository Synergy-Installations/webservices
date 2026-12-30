/**
 * What a save changed at a partner or an article, in words for the
 * Änderungsprotokoll. Pure.
 */
import { formatCents } from "../platform/money";
import { describeProvenance } from "../platform/provenance";
import type { ArticleInput, PurchasePrice } from "./article";
import { GOODS_GROUPS, OFFER_GROUPS, ROOF_TYPES, UNITS } from "./groups";
import {
  PARTNER_KINDS,
  PartnerInput,
  RELIABILITY,
  REQUEST_CHANNELS,
} from "./partner";

export interface Change {
  key: string;
  before: string | null;
  after: string | null;
}

const listed = (words: string[]) => (words.length ? words.join(", ") : null);

const partnerWords = (partner: PartnerInput) => ({
  Name: partner.name,
  Art: PARTNER_KINDS[partner.kind],
  Warengruppen: listed(partner.goodsGroups.map((key) => GOODS_GROUPS[key])),
  "Anfragen über": REQUEST_CHANNELS[partner.requestChannel],
  Ansprechpartner: partner.contactName || null,
  "E-Mail": partner.email || null,
  Telefon: partner.phone || null,
  Internetadresse: partner.link || null,
  Notiz: partner.note || null,
  Verlässlichkeit: partner.reliability
    ? RELIABILITY[partner.reliability]
    : null,
  Status: partner.active ? "aktiv" : "nicht mehr aktiv",
});

type ArticleWithPrice = ArticleInput & { price: PurchasePrice | null };

const articleWords = (article: ArticleWithPrice) => ({
  Name: article.name,
  Artikelnummer: article.number || null,
  "Teil des Angebots": OFFER_GROUPS[article.group],
  Warengruppe: GOODS_GROUPS[article.goodsGroup],
  Einheit: UNITS[article.unit],
  Dacharten: listed(article.roofTypes.map((key) => ROOF_TYPES[key])),
  Einkaufspreis: article.price
    ? `${formatCents(article.price.cents)} (${describeProvenance(article.price)})`
    : null,
  Status: article.active ? "aktiv" : "nicht mehr aktiv",
});

function compare<T extends Record<string, string | null>>(
  before: T | null,
  after: T
): Change[] {
  return Object.keys(after)
    .map((key) => ({ key, before: before?.[key] ?? null, after: after[key] }))
    .filter((change) => change.before !== change.after);
}

export const partnerChanges = (
  before: PartnerInput | null,
  after: PartnerInput
): Change[] => compare(before && partnerWords(before), partnerWords(after));

export const articleChanges = (
  before: ArticleWithPrice | null,
  after: ArticleWithPrice
): Change[] => compare(before && articleWords(before), articleWords(after));
