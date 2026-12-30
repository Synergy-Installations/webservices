/**
 * The lines of an offer and what they add up to — pure. The one place where
 * prices are rounded:
 *
 *   Einzelpreis = Einkauf × (1 + Aufschlag), rounded to a cent
 *   Zeile       = Menge × Einzelpreis, rounded to a cent
 *   Netto       = sum of all lines (without the optional ones)
 *   USt         = taken once from Netto, rounded to a cent
 *
 * So everybody who checks an offer with a calculator gets the same sums.
 */
import { OFFER_GROUPS, OfferGroup, Unit } from "../material/groups";
import {
  addMarkup,
  sumCents,
  Tax,
  timesCents,
  Totals,
  totalsOf,
} from "../platform/money";
import type { Provenance } from "../platform/provenance";

export interface OfferLine {
  /** Stays the same while the offer is edited. */
  id: string;
  group: OfferGroup;
  description: string;
  /** Product or kind, e.g. „Musterwerk 400 W“. */
  type: string;
  quantity: number;
  unit: Unit;
  /** The customer may choose it; it is not part of the sums. */
  optional: boolean;

  /** The price for the customer; null: „Preis fehlt“. */
  unitCents: number | null;

  // Only for the office from here on (see customerView.ts).
  articleId: string | null;
  /** What it costs SYNERGIE; null: not known. */
  purchaseCents: number | null;
  /** In percent; null: the price was typed by hand. */
  markupPercent: number | null;
  /** Where the price is from; null as long as there is none. */
  price: Provenance | null;
  /** Suggested by Claude, and nobody has looked at it yet. */
  fromClaude: boolean;
}

/** What the line is called in a list: the product, or else the work. */
export const lineName = ({
  articleId,
  type,
  description,
}: Pick<OfferLine, "articleId" | "type" | "description">): string =>
  (articleId && type) || description;

/** What makes a price: an Einkaufspreis with Aufschlag, or typed by hand. */
export const unitPriceOf = ({
  purchaseCents,
  markupPercent,
  unitCents,
}: Pick<OfferLine, "purchaseCents" | "markupPercent" | "unitCents">):
  | number
  | null =>
  purchaseCents !== null && markupPercent !== null
    ? addMarkup(purchaseCents, markupPercent)
    : unitCents;

export const lineNet = (
  line: Pick<OfferLine, "unitCents" | "quantity">
): number | null =>
  line.unitCents === null ? null : timesCents(line.unitCents, line.quantity);

const counted = (lines: readonly OfferLine[]) =>
  lines.filter((line) => !line.optional);

/** Sums of all lines that count and have a price. */
export const offerTotals = (lines: readonly OfferLine[], tax: Tax): Totals =>
  totalsOf(
    counted(lines).map((line) => lineNet(line) ?? 0),
    tax
  );

export interface GroupTotal {
  group: OfferGroup;
  netCents: number;
}

/** Netto per group, in the order of the offer; empty groups are left out. */
export const groupTotals = (lines: readonly OfferLine[]): GroupTotal[] =>
  (Object.keys(OFFER_GROUPS) as OfferGroup[])
    .map((group) => ({
      group,
      lines: counted(lines).filter((line) => line.group === group),
    }))
    .filter(({ lines: own }) => own.length > 0)
    .map(({ group, lines: own }) => ({
      group,
      netCents: sumCents(own.map((line) => lineNet(line) ?? 0)),
    }));

export interface Margin {
  /** Deckungsbeitrag: Netto minus Einkauf, over the lines below. */
  cents: number;
  /** Of the Netto of those lines, in percent with one digit; null at 0 €. */
  percent: number | null;
  /** Lines whose Einkaufspreis nobody knows: they are not counted. */
  unknownLines: number;
}

export function marginOf(lines: readonly OfferLine[]): Margin {
  const priced = counted(lines).filter((line) => line.unitCents !== null);
  const known = priced.filter((line) => line.purchaseCents !== null);
  const net = sumCents(known.map((line) => lineNet(line)!));
  const purchase = sumCents(
    known.map((line) => timesCents(line.purchaseCents!, line.quantity))
  );
  const cents = net - purchase;
  return {
    cents,
    percent: net > 0 ? Math.round((cents / net) * 1000) / 10 : null,
    unknownLines: priced.length - known.length,
  };
}

/** Lines of the work itself; the counter-calculation compares with them. */
const WORK_GROUPS: readonly OfferGroup[] = [
  "labour",
  "transport",
  "organisation",
];

export const workNet = (lines: readonly OfferLine[]): number =>
  sumCents(
    counted(lines)
      .filter((line) => WORK_GROUPS.includes(line.group))
      .map((line) => lineNet(line) ?? 0)
  );
