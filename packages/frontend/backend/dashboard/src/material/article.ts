/**
 * Articles with their purchase price — names and checks, pure. The model is
 * db/models/article.ts. Purchase prices are for the office only
 * (`canSeePrices`): never send an article to anyone else without
 * `withoutPrices`.
 */
import {
  isDocumentId,
  isObject,
  omitFields,
  readText,
} from "../platform/inputs";
import { isCents, parseEuro } from "../platform/money";
import { parseProvenance, Provenance } from "../platform/provenance";
import {
  GOODS_GROUPS,
  GoodsGroup,
  isKeyOf,
  knownKeys,
  OFFER_GROUPS,
  OfferGroup,
  ROOF_TYPES,
  RoofType,
  Unit,
  UNITS,
} from "./groups";

/** A purchase price in cents per unit, without tax. */
export interface PurchasePrice extends Provenance {
  cents: number;
}

export interface ArticleInput {
  /** Number at the dealer; "" if there is none. */
  number: string;
  name: string;
  /** Part of the offer it belongs to. */
  group: OfferGroup;
  goodsGroup: GoodsGroup;
  unit: Unit;
  /** Who sells it; null if it is not from a partner. */
  partnerId: string | null;
  /** Only for these roofs; empty: for every roof. */
  roofTypes: RoofType[];
  active: boolean;
}

export type ArticleErrors = Partial<
  Record<keyof ArticleInput | "price", string>
>;

export const ARTICLE_LIMITS = { number: 80, name: 240 } as const;

/** Earlier prices kept with an article; the oldest go first. */
export const MAX_EARLIER_PRICES = 50;

/** The checked article without its price (see `parsePurchasePrice`). */
export function parseArticle(
  body: unknown
): { value: ArticleInput } | { errors: ArticleErrors } {
  const input = isObject(body) ? body : {};
  const errors: ArticleErrors = {};
  const number = readText(input.number);
  const name = readText(input.name);
  if (!name) errors.name = "Bitte den Namen eintragen.";
  for (const [field, text] of [
    ["number", number],
    ["name", name],
  ] as const) {
    if (text.length > ARTICLE_LIMITS[field]) {
      errors[field] = `Bitte höchstens ${ARTICLE_LIMITS[field]} Zeichen.`;
    }
  }
  if (!isKeyOf(OFFER_GROUPS, input.group)) {
    errors.group = "Bitte wählen, wohin der Artikel im Angebot gehört.";
  }
  if (!isKeyOf(GOODS_GROUPS, input.goodsGroup)) {
    errors.goodsGroup = "Bitte eine Warengruppe wählen.";
  }
  if (!isKeyOf(UNITS, input.unit)) {
    errors.unit = "Bitte eine Einheit wählen.";
  }
  const partnerId = input.partnerId || null;
  if (partnerId !== null && !isDocumentId(partnerId)) {
    errors.partnerId = "Bitte einen Partner aus der Liste wählen.";
  }
  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      number,
      name,
      group: input.group as OfferGroup,
      goodsGroup: input.goodsGroup as GoodsGroup,
      unit: input.unit as Unit,
      partnerId: partnerId as string | null,
      roofTypes: knownKeys(ROOF_TYPES, input.roofTypes),
      active: input.active !== false,
    },
  };
}

/**
 * A price with its source: `{ cents }` or `{ amount: „1.234,50“ }` together
 * with source, assumed and asOf.
 */
export function parsePurchasePrice(
  body: unknown,
  today?: string
): { value: PurchasePrice } | { error: string } {
  const input = isObject(body) ? body : {};
  const cents = isCents(input.cents) ? input.cents : parseEuro(input.amount);
  if (cents === null || cents < 0) {
    return { error: "Bitte einen Preis eintragen, zum Beispiel 1.234,50." };
  }
  const provenance = parseProvenance(input, today);
  if ("error" in provenance) return provenance;
  return { value: { cents, ...provenance.value } };
}

const samePrice = (a: PurchasePrice, b: PurchasePrice) =>
  a.cents === b.cents &&
  a.source === b.source &&
  a.assumed === b.assumed &&
  a.asOf === b.asOf;

export interface ArticlePrices {
  price: PurchasePrice | null;
  /** Newest first. */
  earlierPrices: PurchasePrice[];
}

/**
 * Sets a new price and keeps the one it replaces. Null if it is the same
 * price: nothing to store.
 */
export function withPrice(
  prices: ArticlePrices,
  next: PurchasePrice
): ArticlePrices | null {
  if (prices.price && samePrice(prices.price, next)) return null;
  return {
    price: next,
    earlierPrices: [
      ...(prices.price ? [prices.price] : []),
      ...prices.earlierPrices,
    ].slice(0, MAX_EARLIER_PRICES),
  };
}

const PRICE_FIELDS = ["price", "earlierPrices", "partnerId"] as const;

/**
 * An article for people who may not see prices (Monteure on the material
 * list): what it is, not what it costs or who sells it.
 */
export const withoutPrices = <T extends object>(article: T) =>
  omitFields(article, PRICE_FIELDS);
