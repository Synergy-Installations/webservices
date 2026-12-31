/**
 * Nachkalkulation: what the work really cost against its price — pure, only
 * for the office. Hours and km come from „Vor Ort“, the material from the
 * list („Verbaut“), what they cost from „Partner & Preise“ and the offer.
 * Whatever is not known is named, never guessed.
 */
import { CalculationInput } from "../offers/calculation";
import type { CalculationValues } from "../offers/calculationValues";
import { offerTotals, OfferLine } from "../offers/lines";
import type { OfferContent } from "../offers/offer";
import { checkPrice } from "../offers/priceCheck";
import type { WorkSummary } from "../orders/workSummary";
import { sumCents, timesCents } from "../platform/money";
import { describeProvenance, Provenance } from "../platform/provenance";

export interface PriceOfArticle extends Provenance {
  cents: number;
}

export interface CostRow {
  key: "hours" | "km" | "material" | "external";
  label: string;
  /** „24 h“, „18 h“; null: not planned or not written down. */
  planned: number | null;
  actual: number | null;
  unit: string;
  plannedCents: number | null;
  actualCents: number | null;
  /** Where the prices are from, one sentence each. */
  sources: string[];
  /** One of the numbers behind it is only an assumption. */
  assumed: boolean;
}

export interface PostCalculation {
  /** Net price the customer pays, with the decisions of the comparison. */
  priceCents: number;
  /** Net price of the accepted offer. */
  offeredCents: number;
  rows: CostRow[];
  plannedCents: number;
  costCents: number;
  /** What is left of the price. */
  restCents: number;
  /** Of the price, one digit; null at 0 €. */
  restPercent: number | null;
  /** What is missing for a whole result, in words. */
  missing: string[];
}

const unique = (values: readonly string[]): string[] =>
  Array.from(new Set(values));

const purchaseOf = (line: OfferLine): PriceOfArticle | null =>
  line.purchaseCents === null
    ? null
    : {
        cents: line.purchaseCents,
        source: line.price?.source ?? "Angebot",
        assumed: line.price?.assumed ?? true,
        asOf: line.price?.asOf ?? "",
      };

export function postCalculation(input: {
  content: Pick<OfferContent, "lines" | "tax" | "calculation">;
  billedCents: number;
  work: Pick<WorkSummary, "hours" | "km" | "material" | "days">;
  values: CalculationValues;
  /** Purchase prices of today, for material that is not in the offer. */
  articlePrices: ReadonlyMap<string, PriceOfArticle>;
}): PostCalculation {
  const { content, work, values, articlePrices } = input;
  const calculation: CalculationInput | null = content.calculation;
  const missing: string[] = [];
  const hasWork = work.days.length > 0;

  /** A row that is a number times a price of „Partner & Preise“. */
  const timed = (
    key: "hours" | "km",
    label: string,
    unit: string,
    planned: number | null,
    actual: number | null,
    cents: number | null | undefined,
    provenance: Provenance | undefined,
    rateName: string
  ): CostRow => {
    const isNeeded = !!planned || !!actual;
    if (isNeeded && (cents === null || cents === undefined)) {
      missing.push(`${rateName} bei „Partner & Preise“`);
    }
    const price = (quantity: number | null) =>
      quantity === null || cents === null || cents === undefined
        ? null
        : timesCents(cents, quantity);
    return {
      key,
      label,
      planned,
      actual,
      unit,
      plannedCents: price(planned),
      actualCents: price(actual),
      sources: provenance ? [describeProvenance(provenance)] : [],
      assumed: provenance?.assumed ?? false,
    };
  };

  const hours = calculation?.hours ?? null;
  const persons = calculation?.persons ?? null;
  if (!hasWork) missing.push("Stunden und Kilometer unter „Vor Ort“");
  const hoursRow = timed(
    "hours",
    "Arbeitszeit",
    "h",
    hours !== null && persons !== null ? hours * persons : null,
    hasWork ? work.hours.total : null,
    values.check.hourCents,
    values.provenance.check,
    "Stundensatz"
  );
  const kmRow = timed(
    "km",
    "Fahrt",
    "km",
    calculation ? calculation.kilometres : null,
    hasWork ? work.km : null,
    values.running.km,
    values.provenance.running,
    "Preis je km"
  );

  // Material: planned as in the offer, used as in the material list.
  const materialLines = content.lines.filter(
    ({ group, optional }) =>
      !optional && (group === "material" || group === "smallParts")
  );
  const used = work.material.installed.map((line) => {
    const offered = content.lines.find(
      (other) =>
        other.unit === line.unit &&
        ((!!line.articleId && other.articleId === line.articleId) ||
          (other.type || other.description).trim().toLowerCase() ===
            line.name.trim().toLowerCase())
    );
    return {
      quantity: line.installed,
      price:
        (offered && purchaseOf(offered)) ??
        (line.articleId ? articlePrices.get(line.articleId) : undefined) ??
        null,
    };
  });
  const plannedPrices = materialLines.map((line) => ({
    quantity: line.quantity,
    price: purchaseOf(line),
  }));
  const costOf = (lines: typeof plannedPrices) =>
    sumCents(
      lines.flatMap(({ quantity, price }) =>
        price ? [timesCents(price.cents, quantity)] : []
      )
    );
  const unknown = used.filter(({ price }) => !price).length;
  if (unknown) {
    missing.push(
      `Einkaufspreis von ${unknown === 1 ? "1 Material" : `${unknown} Materialien`}`
    );
  }
  if (materialLines.length && !used.length) {
    missing.push("Material, das auf „Verbaut“ steht");
  }
  const materialPrices = [...plannedPrices, ...used].flatMap(({ price }) =>
    price ? [price] : []
  );
  const materialRow: CostRow = {
    key: "material",
    label: "Material",
    planned: materialLines.length || null,
    actual: used.length || null,
    unit: "Zeilen",
    plannedCents: costOf(plannedPrices),
    actualCents: used.length ? costOf(used) : null,
    sources: unique(
      materialPrices.map((price) =>
        price.asOf ? describeProvenance(price) : price.source
      )
    ),
    assumed: materialPrices.some(({ assumed }) => assumed),
  };

  const rows = [hoursRow, kmRow, materialRow];
  if (calculation && (calculation.partnerScope || calculation.externalCents)) {
    const { check } = checkPrice(calculation, values, 0, calculation.kwp);
    const cents = check?.externalCents ?? null;
    if (cents === null) missing.push("Kosten des Montagepartners");
    rows.push({
      key: "external",
      label: "Montagepartner und Fremdrechnungen",
      planned: null,
      actual: null,
      unit: "",
      plannedCents: cents,
      // Their bills are not in the dashboard: as planned, and marked.
      actualCents: cents,
      sources: values.provenance.partner
        ? [describeProvenance(values.provenance.partner)]
        : [],
      assumed: true,
    });
  }

  const costCents = sumCents(rows.map((row) => row.actualCents ?? 0));
  const priceCents = input.billedCents;
  const restCents = priceCents - costCents;
  return {
    priceCents,
    offeredCents: offerTotals(content.lines, content.tax).netCents,
    rows,
    plannedCents: sumCents(rows.map((row) => row.plannedCents ?? 0)),
    costCents,
    restCents,
    restPercent:
      priceCents > 0 ? Math.round((restCents / priceCents) * 1000) / 10 : null,
    missing: unique(missing),
  };
}
