/**
 * The calculation of an offer: from what is to be done to lines with prices.
 * Pure, the same in the browser (live) and on the server (what counts).
 *
 * It never guesses a price. A value that is missing gives a line without a
 * price and says in words what is missing (`missing`).
 */
import type { ArticleInput, PurchasePrice } from "../material/article";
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
} from "../material/groups";
import {
  formatDay,
  isDocumentId,
  isObject,
  readNumber,
  readText,
} from "../platform/inputs";
import {
  isCents,
  parseEuro,
  parseTax,
  Tax,
  timesCents,
  Totals,
} from "../platform/money";
import { ageInDays, Provenance } from "../platform/provenance";
import {
  COMPONENT_KEYS,
  COMPONENT_OPTIONS,
  ComponentKey,
  HANDOVER_LEVELS,
  HandoverKey,
} from "../templates/stepTemplates";
import {
  CalculationValues,
  CUSTOMER_TYPES,
  CustomerType,
  EFFORT_SURCHARGES,
  EffortKey,
  PARTNER_SCOPES,
  RUNNING_COSTS,
  RunningCost,
  SURCHARGES,
  SurchargeKey,
  ValueSection,
} from "./calculationValues";
import {
  Margin,
  marginOf,
  OfferLine,
  offerTotals,
  unitPriceOf,
  workNet,
} from "./lines";
import { checkPrice, PriceCheckInput, PriceCheckResult } from "./priceCheck";
import {
  addServiceLines,
  readServicesInput,
  type ServicesInput,
} from "./serviceCalculation";

export const OFFER_VARIANTS = {
  complete: "Mit Material",
  materialOnly: "Nur Material",
  labourOnly: "Nur Dienstleistung",
} as const;
export type OfferVariant = keyof typeof OFFER_VARIANTS;

const VARIANT_GROUPS: Record<OfferVariant, readonly OfferGroup[]> = {
  complete: ["material", "labour", "transport", "organisation", "smallParts"],
  materialOnly: ["material", "smallParts"],
  labourOnly: ["labour", "transport", "organisation"],
};

/** An article as the calculation needs it. */
export interface PricedArticle extends Omit<ArticleInput, "partnerId"> {
  _id: string;
  price: PurchasePrice | null;
}

export interface ChosenArticle {
  articleId: string;
  /** Null: as many as the system needs (see `usualQuantity`). */
  quantity: number | null;
}

export interface CalculationInput
  extends Omit<PriceCheckInput, "services">, ServicesInput {
  customerType: CustomerType;
  variant: OfferVariant;
  /** How far SYNERGIE installs („Schnittstelle“). */
  handover: HandoverKey | null;
  /** What SYNERGIE supplies. */
  components: ComponentKey[];
  kwp: number | null;
  modules: number | null;
  roofType: RoofType | null;
  articles: ChosenArticle[];
  surcharges: { key: SurchargeKey; metres: number | null }[];
  effort: { key: EffortKey; cents: number | null }[];
  electrical: boolean;
  /** There and back, for one day; `kilometres` is the product of both. */
  kmPerDay: number | null;
  days: number | null;
  nights: number | null;
  nightPersons: number | null;
  storage: boolean;
  management: boolean;
  /** Other Aufschläge than on „Partner & Preise“, in percent. */
  margins: Partial<Record<OfferGroup, number>>;
  /** By the id of a line. */
  lineMargins: Record<string, number>;
  tax: Tax;
}

export const EMPTY_CALCULATION: CalculationInput = {
  customerType: "private",
  variant: "complete",
  handover: null,
  components: [],
  kwp: null,
  modules: null,
  roofType: null,
  articles: [],
  surcharges: [],
  effort: [],
  electrical: false,
  kmPerDay: null,
  days: 1,
  nights: null,
  nightPersons: null,
  storage: false,
  management: false,
  margins: {},
  lineMargins: {},
  hours: null,
  persons: null,
  kilometres: 0,
  externalCents: 0,
  partnerScope: null,
  partnerExtras: [],
  tax: { rate: 20 },
};

/** What only makes sense with a plant on the roof. */
const WITHOUT_PLANT: Partial<CalculationInput> = {
  handover: null,
  components: [],
  kwp: null,
  modules: null,
  roofType: null,
  articles: [],
  surcharges: [],
  effort: [],
  electrical: false,
  storage: false,
  management: false,
  partnerScope: null,
  partnerExtras: [],
};

/** With the services to offer; one without a plant has none of its values. */
export const withServices = (
  input: CalculationInput,
  chosen: ServicesInput
): CalculationInput =>
  chosen.services?.length
    ? {
        ...input,
        ...(chosen.plant ? {} : WITHOUT_PLANT),
        services: chosen.services,
        plant: chosen.plant ?? null,
      }
    : input;

/* ------------------------------------------------------------------ */
/* Reading what was typed                                               */
/* ------------------------------------------------------------------ */

const LIMITS = {
  kwp: 100_000,
  modules: 200_000,
  articles: 100,
  quantity: 1_000_000,
  metres: 1_000,
  km: 10_000,
  days: 1_000,
  persons: 200,
  hours: 100_000,
  percent: 500,
} as const;

/** A line id: from the calculation or made by the browser. */
export const isLineId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w:-]{1,80}$/.test(value);

/**
 * The input out of what the form holds: numbers may be typed text. Always
 * gives an input to go on with; `errors` names the fields that could not be
 * read (they count as empty).
 */
export function readCalculationInput(body: unknown): {
  input: CalculationInput;
  errors: Record<string, string>;
} {
  const raw = isObject(body) ? body : {};
  const errors: Record<string, string> = {};
  const isBlank = (value: unknown) =>
    typeof value !== "number" && readText(value) === "";
  const number = (place: string, value: unknown, max: number) => {
    if (isBlank(value)) return null;
    const read = readNumber(value);
    if (read === null || read < 0 || read > max) {
      errors[place] = "Bitte eine Zahl eintragen.";
      return null;
    }
    return read;
  };
  const whole = (place: string, value: unknown, max: number) => {
    const read = number(place, value, max);
    if (read === null || Number.isInteger(read)) return read;
    errors[place] = "Bitte eine ganze Zahl eintragen.";
    return null;
  };
  const cents = (place: string, value: unknown) => {
    if (isBlank(value)) return null;
    const read = isCents(value) ? value : parseEuro(value);
    if (read === null || read < 0) {
      errors[place] = "Bitte einen Betrag eintragen, zum Beispiel 250,00.";
      return null;
    }
    return read;
  };
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter(isObject) : [];
  const once = <T>(rows: T[], keyOf: (row: T) => string) =>
    rows.filter(
      (row, index) =>
        rows.findIndex((other) => keyOf(other) === keyOf(row)) === index
    );

  const margins: Partial<Record<OfferGroup, number>> = {};
  const typedMargins = isObject(raw.margins) ? raw.margins : {};
  for (const group of Object.keys(OFFER_GROUPS) as OfferGroup[]) {
    const percent = number(
      `margins.${group}`,
      typedMargins[group],
      LIMITS.percent
    );
    if (percent !== null) margins[group] = percent;
  }
  const lineMargins: Record<string, number> = {};
  for (const [id, value] of Object.entries(
    isObject(raw.lineMargins) ? raw.lineMargins : {}
  )) {
    if (!isLineId(id)) continue;
    const percent = number(`lineMargins.${id}`, value, LIMITS.percent);
    if (percent !== null) lineMargins[id] = percent;
  }

  const kmPerDay = number("kmPerDay", raw.kmPerDay, LIMITS.km);
  const days = whole("days", raw.days, LIMITS.days);
  const tax = parseTax(raw.tax ?? { rate: 20 });
  if ("error" in tax) errors.tax = tax.error;

  const input: CalculationInput = {
    customerType: isKeyOf(CUSTOMER_TYPES, raw.customerType)
      ? raw.customerType
      : "private",
    variant: isKeyOf(OFFER_VARIANTS, raw.variant) ? raw.variant : "complete",
    handover: HANDOVER_LEVELS.find((level) => level === raw.handover) ?? null,
    components: COMPONENT_KEYS.filter(
      (key) =>
        Array.isArray(raw.components) &&
        (raw.components as unknown[]).includes(key)
    ),
    kwp: number("kwp", raw.kwp, LIMITS.kwp) || null,
    modules: whole("modules", raw.modules, LIMITS.modules) || null,
    roofType: isKeyOf(ROOF_TYPES, raw.roofType) ? raw.roofType : null,
    articles: once(
      list(raw.articles)
        .filter((row) => isDocumentId(row.articleId))
        .slice(0, LIMITS.articles)
        .map((row) => ({
          articleId: row.articleId as string,
          quantity:
            number(
              `articles.${row.articleId}`,
              row.quantity,
              LIMITS.quantity
            ) || null,
        })),
      (row) => row.articleId
    ),
    surcharges: once(
      list(raw.surcharges)
        .filter((row) => isKeyOf(SURCHARGES, row.key))
        .map((row) => ({
          key: row.key as SurchargeKey,
          metres: number(`surcharges.${row.key}`, row.metres, LIMITS.metres),
        })),
      (row) => row.key
    ),
    effort: once(
      list(raw.effort)
        .filter((row) => isKeyOf(EFFORT_SURCHARGES, row.key))
        .map((row) => ({
          key: row.key as EffortKey,
          cents: cents(`effort.${row.key}`, row.cents),
        })),
      (row) => row.key
    ),
    electrical: raw.electrical === true,
    kmPerDay,
    days,
    nights: whole("nights", raw.nights, LIMITS.days),
    nightPersons: whole("nightPersons", raw.nightPersons, LIMITS.persons),
    storage: raw.storage === true,
    management: raw.management === true,
    margins,
    lineMargins,
    hours: number("hours", raw.hours, LIMITS.hours) || null,
    persons: whole("persons", raw.persons, LIMITS.persons) || null,
    // Not a field of its own: the trips of the offer.
    kilometres: Number(((kmPerDay ?? 0) * (days ?? 1)).toFixed(3)),
    externalCents: cents("externalCents", raw.externalCents) ?? 0,
    partnerScope: isKeyOf(PARTNER_SCOPES, raw.partnerScope)
      ? raw.partnerScope
      : null,
    partnerExtras: Array.isArray(raw.partnerExtras)
      ? raw.partnerExtras.filter(
          (label): label is string => typeof label === "string"
        )
      : [],
    tax: "tax" in tax ? tax.tax : { rate: 20 },
  };
  return { input: withServices(input, readServicesInput(raw, number)), errors };
}

/* ------------------------------------------------------------------ */
/* Calculating                                                          */
/* ------------------------------------------------------------------ */

/** Where the office finds the goods for a component. */
export const COMPONENT_GOODS: Record<ComponentKey, GoodsGroup> = {
  unterkonstruktion: "mounting",
  paneele: "modules",
  kabelweg: "cables",
  uess: "protection",
  wechselrichter: "inverters",
  smartmeter: "other",
  speicher: "storage",
  notstrom: "other",
  energiemanager: "other",
  wallbox: "wallboxes",
};

export const COMPONENT_LABELS = Object.fromEntries(
  COMPONENT_KEYS.map((key) => [key, COMPONENT_OPTIONS[key].label])
) as Record<ComponentKey, string>;

/** As many as the system needs; the office can change it. */
export function usualQuantity(
  article: Pick<PricedArticle, "unit" | "goodsGroup">,
  { kwp, modules }: Pick<CalculationInput, "kwp" | "modules">
): number | null {
  if (article.unit === "kwp") return kwp;
  if (
    article.unit === "piece" &&
    (article.goodsGroup === "modules" || article.goodsGroup === "optimizers")
  ) {
    return modules;
  }
  return 1;
}

export interface MissingValue {
  /** „Preis je km“ */
  what: string;
  /** Where to enter it: Kalkulationswerte, Artikel or here in the form. */
  where: "values" | "articles" | "input";
}

export interface Calculation {
  lines: OfferLine[];
  missing: MissingValue[];
  /** Worth a look, but no reason to stop: old prices, assumptions. */
  notes: string[];
  totals: Totals;
  margin: Margin;
  priceCheck: PriceCheckResult;
}

interface Draft {
  id: string;
  group: OfferGroup;
  description: string;
  type?: string;
  quantity: number;
  unit: Unit;
  articleId?: string;
  purchaseCents: number | null;
  price: Provenance | null;
  /** Null: for the whole job; missing: for the plant. */
  service?: string | null;
}

export function calculate(
  input: CalculationInput,
  {
    values,
    articles,
    today,
    maxAgeDays = null,
  }: {
    values: CalculationValues;
    articles: readonly PricedArticle[];
    today: string;
    /** Older prices are pointed out. */
    maxAgeDays?: number | null;
  }
): Calculation {
  const groups = VARIANT_GROUPS[input.variant];
  const missing: MissingValue[] = [];
  const notes: string[] = [];
  const lines: OfferLine[] = [];
  const { kwp } = input;
  const plantKey = (input.services && input.plant?.key) || null;
  /** Only an offer with several services says what a line is for. */
  const forService = (key: string | null) => (key ? { service: key } : {});

  const miss = (what: string, where: MissingValue["where"]) => {
    if (!missing.some((entry) => entry.what === what)) {
      missing.push({ what, where });
    }
  };
  const fromSection = (
    section: ValueSection,
    detail: string,
    assumed = false
  ): Provenance | null => {
    const provenance = values.provenance[section];
    return provenance
      ? {
          source: `${provenance.source}: ${detail}`.slice(0, 200),
          assumed: provenance.assumed || assumed,
          asOf: provenance.asOf,
        }
      : null;
  };

  const add = (draft: Draft) => {
    if (!groups.includes(draft.group)) return;
    const markup =
      input.lineMargins[draft.id] ??
      input.margins[draft.group] ??
      values.margins[input.customerType][draft.group];
    if (draft.purchaseCents !== null && markup === undefined) {
      miss(
        `Aufschlag für ${OFFER_GROUPS[draft.group]} (${CUSTOMER_TYPES[input.customerType]})`,
        "values"
      );
    }
    const markupPercent =
      draft.purchaseCents !== null && markup !== undefined ? markup : null;
    lines.push({
      id: draft.id,
      group: draft.group,
      description: draft.description,
      type: draft.type ?? "",
      quantity: draft.quantity,
      unit: draft.unit,
      optional: false,
      articleId: draft.articleId ?? null,
      purchaseCents: draft.purchaseCents,
      markupPercent,
      unitCents: unitPriceOf({
        purchaseCents: draft.purchaseCents,
        markupPercent,
        unitCents: null,
      }),
      price: draft.purchaseCents === null ? null : draft.price,
      fromClaude: false,
      ...forService(draft.service === undefined ? plantKey : draft.service),
    });
  };

  /* Material --------------------------------------------------------- */

  const addArticle = (
    article: PricedArticle,
    quantity: number,
    place: { id: string; service?: string }
  ) => {
    if (!article.price) miss(`Preis für „${article.name}“`, "articles");
    else if (
      maxAgeDays !== null &&
      ageInDays(article.price, today) > maxAgeDays
    ) {
      notes.push(
        `Der Preis für „${article.name}“ ist vom ${formatDay(article.price.asOf)}.`
      );
    }
    add({
      ...place,
      group: article.group,
      description: GOODS_GROUPS[article.goodsGroup],
      type: article.name,
      quantity,
      unit: article.unit,
      articleId: article._id,
      purchaseCents: article.price?.cents ?? null,
      price: article.price && {
        source: article.price.source,
        assumed: article.price.assumed,
        asOf: article.price.asOf,
      },
    });
  };
  const chosen = input.articles.flatMap((choice) => {
    const article = articles.find((entry) => entry._id === choice.articleId);
    return article ? [{ article, quantity: choice.quantity }] : [];
  });
  const goodsOrder = Object.keys(GOODS_GROUPS);
  chosen.sort(
    (a, b) =>
      goodsOrder.indexOf(a.article.goodsGroup) -
      goodsOrder.indexOf(b.article.goodsGroup)
  );
  for (const { article, quantity: typed } of chosen) {
    if (!groups.includes(article.group)) continue;
    const quantity = typed ?? usualQuantity(article, input);
    if (!quantity) {
      miss(
        article.unit === "kwp" ? "Größe der Anlage in kWp" : "Zahl der Module",
        "input"
      );
      continue;
    }
    addArticle(article, quantity, { id: `article:${article._id}` });
  }
  if (groups.includes("material")) {
    for (const component of input.components) {
      const goods = COMPONENT_GOODS[component];
      const label = COMPONENT_LABELS[component];
      const isCovered = chosen.some(({ article }) =>
        goods === "other"
          ? article.name.toLowerCase().includes(label.toLowerCase())
          : article.goodsGroup === goods
      );
      if (isCovered) continue;
      miss(`Artikel für „${label}“`, "input");
      add({
        id: `component:${component}`,
        group: "material",
        description: label,
        quantity: 1,
        unit: "piece",
        purchaseCents: null,
        price: null,
      });
    }
  }

  /* Work --------------------------------------------------------------- */

  /** A line with a price per kWp; without a size there is nothing to count. */
  const perKwp = (draft: Omit<Draft, "quantity" | "unit">) => {
    if (!groups.includes(draft.group)) return;
    if (!kwp) miss("Größe der Anlage in kWp", "input");
    else add({ ...draft, quantity: kwp, unit: "kwp" });
  };

  if (input.handover || input.components.includes("paneele")) {
    const { purchaseCents, price, problem, note } = mountingPrice(
      input,
      values,
      fromSection
    );
    if (problem && kwp && groups.includes("labour")) miss(problem, "values");
    if (note && groups.includes("labour")) notes.push(note);
    perKwp({
      id: "mounting",
      group: "labour",
      description: "Montage der PV-Module",
      type: input.roofType ? ROOF_TYPES[input.roofType] : "",
      purchaseCents,
      price,
    });
  }

  for (const { key, metres } of input.surcharges) {
    const { label, needsLength } = SURCHARGES[key];
    const { boundaryKwp, steps } = values.surcharges;
    const isLarge = !!kwp && boundaryKwp !== null && kwp >= boundaryKwp;
    const base = values.surcharges[isLarge ? "large" : "small"][key];
    let factor: number | null = null;
    if (!groups.includes("labour")) continue;
    if (metres === null) {
      if (needsLength) miss(`Länge für „${label}“`, "input");
      else factor = 1;
    } else {
      factor = steps.find((step) => metres < step.belowMetres)?.factor ?? null;
      if (factor === null) {
        miss(
          steps.length
            ? `Faktor für ${decimal(metres)} m Länge`
            : "Längenstufen der Aufpreise",
          "values"
        );
      }
    }
    if (base === undefined) {
      miss(
        `Aufpreis „${label}“${isLarge ? " für große Anlagen" : ""}`,
        "values"
      );
    }
    perKwp({
      id: `surcharge:${key}`,
      group: "labour",
      description:
        metres === null ? label : `${label}, Länge ${decimal(metres)} m`,
      purchaseCents:
        base === undefined || factor === null ? null : timesCents(base, factor),
      price: fromSection("surcharges", label),
    });
  }

  for (const { key, cents } of input.effort) {
    if (!groups.includes("labour")) continue;
    const label = EFFORT_SURCHARGES[key];
    if (cents === null) miss(`Betrag für „${label}“`, "input");
    lines.push({
      id: `effort:${key}`,
      group: "labour",
      description: label,
      type: "",
      quantity: 1,
      unit: "flat",
      optional: false,
      articleId: null,
      purchaseCents: null,
      markupPercent: null,
      unitCents: cents,
      // Typed for this one offer, by estimate.
      price:
        cents === null
          ? null
          : { source: "Nach Aufwand geschätzt", assumed: true, asOf: today },
      fromClaude: false,
      ...forService(plantKey),
    });
  }

  /* Single amounts ------------------------------------------------------ */

  const runningPrice = (key: RunningCost, group: OfferGroup) => {
    const cents = values.running[key];
    if (cents === undefined && groups.includes(group)) {
      miss(`Preis für „${RUNNING_COSTS[key].label}“`, "values");
    }
    return {
      purchaseCents: cents ?? null,
      price: fromSection("running", RUNNING_COSTS[key].label),
    };
  };

  if (input.electrical) {
    add({
      id: "electrical",
      group: "labour",
      description: "Elektroinstallation (AC)",
      type: "Einreichung beim Netzbetreiber, Anschluss, Prüfbefund, Inbetriebnahme",
      quantity: 1,
      unit: "flat",
      ...runningPrice("electrical", "labour"),
    });
  }
  if (input.kilometres > 0) {
    const days = input.days ?? 1;
    add({
      id: "driving",
      service: null,
      group: "transport",
      description: "Anfahrt",
      type:
        days > 1 ? `${days} Tage, je ${decimal(input.kmPerDay ?? 0)} km` : "",
      quantity: input.kilometres,
      unit: "km",
      ...runningPrice("km", "transport"),
    });
  }
  if (input.nights) {
    if (!input.nightPersons) {
      if (groups.includes("organisation")) {
        miss("Personen für die Nächtigung", "input");
      }
    } else {
      add({
        id: "nights",
        service: null,
        group: "organisation",
        description: "Nächtigung",
        type: `${input.nightPersons} × ${input.nights} ${input.nights === 1 ? "Nacht" : "Nächte"}`,
        quantity: input.nights * input.nightPersons,
        unit: "piece",
        ...runningPrice("night", "organisation"),
      });
    }
  }
  if (input.storage) {
    perKwp({
      id: "storage",
      group: "organisation",
      description: "Lagerhaltung",
      ...runningPrice("storage", "organisation"),
    });
  }
  if (input.management) {
    perKwp({
      id: "management",
      group: "organisation",
      description: "Projektmanagement",
      ...runningPrice("management", "organisation"),
    });
  }

  /* Other services ------------------------------------------------------- */

  for (const service of input.services ?? []) {
    addServiceLines(service, {
      values,
      articles,
      groups,
      add,
      addArticle,
      miss,
      note: (words) => notes.push(words),
    });
  }

  const groupOrder = Object.keys(OFFER_GROUPS);
  const ordered = lines
    .map((line, index) => ({ line, index }))
    .sort(
      (a, b) =>
        groupOrder.indexOf(a.line.group) - groupOrder.indexOf(b.line.group) ||
        a.index - b.index
    )
    .map(({ line }) => line);

  return {
    lines: ordered,
    missing,
    notes,
    totals: offerTotals(ordered, input.tax),
    margin: marginOf(ordered),
    priceCheck: checkPrice(input, values, workNet(ordered), kwp),
  };
}

const decimal = (value: number) => String(value).replace(".", ",");

/** The price per kWp for the work on the roof, from the table that counts. */
function mountingPrice(
  { kwp, roofType }: CalculationInput,
  { labour }: CalculationValues,
  fromSection: (
    section: ValueSection,
    detail: string,
    assumed?: boolean
  ) => Provenance | null
): {
  purchaseCents: number | null;
  price: Provenance | null;
  problem?: string;
  note?: string;
} {
  const nothing = { purchaseCents: null, price: null };
  if (labour.basis === "size") {
    if (!labour.tiers.length) {
      return { ...nothing, problem: "Preis für die Montage am Dach" };
    }
    const tier = labour.tiers.find(
      ({ belowKwp }) => belowKwp === null || (kwp ?? 0) < belowKwp
    );
    if (!tier) {
      return {
        ...nothing,
        problem: `Preis für die Montage ab ${decimal(labour.tiers[labour.tiers.length - 1].belowKwp!)} kWp`,
      };
    }
    return {
      purchaseCents: tier.cents,
      price: fromSection(
        "labour",
        tier.belowKwp === null
          ? "Montage, größte Stufe"
          : `Montage unter ${decimal(tier.belowKwp)} kWp`
      ),
    };
  }

  const own = roofType ? labour.roofs[roofType] : undefined;
  if (own !== undefined) {
    return {
      purchaseCents: own,
      price: fromSection("labour", `Montage ${ROOF_TYPES[roofType!]}`),
    };
  }
  // The rule of the house: reckon with tiles, only shingles are different.
  const tile = labour.roofs.tile;
  if (roofType === "shingle" || tile === undefined) {
    return {
      ...nothing,
      problem: `Preis für die Montage (${ROOF_TYPES[roofType ?? "tile"]})`,
    };
  }
  return {
    purchaseCents: tile,
    price: fromSection("labour", "Montage Ziegel", true),
    note: roofType
      ? `Für ${ROOF_TYPES[roofType]} gibt es keinen eigenen Preis. Gerechnet ist mit Ziegel.`
      : "Die Dachart ist nicht bekannt. Gerechnet ist mit Ziegel.",
  };
}

/** Known roof types of an article, for a choice that fits the roof. */
export const fitsRoof = (
  article: Pick<PricedArticle, "roofTypes">,
  roofType: RoofType | null
): boolean => {
  const roofs = knownKeys(ROOF_TYPES, article.roofTypes);
  return !roofs.length || !roofType || roofs.includes(roofType);
};
