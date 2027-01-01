/**
 * The part of a calculation for services other than Photovoltaik: what was
 * chosen, and the lines it gives. Pure; calculation.ts does the rest (Aufschlag,
 * sums), so there is one way to round.
 *
 * Without such a service `services` is missing and everything is calculated
 * as ever.
 */
import type { OfferGroup, Unit } from "../material/groups";
import { isDocumentId, isObject, readText } from "../platform/inputs";
import { timesCents } from "../platform/money";
import type { Provenance } from "../platform/provenance";
import { isServiceKey, SERVICE_LIMITS } from "../services/definition";
import type { SubmitService } from "../services/ofProject";
import {
  isHourUnit,
  POSITION_LIMITS,
  pricesOf,
  type ServicePosition,
  unitCost,
} from "../services/positions";
import type { ChosenArticle, MissingValue, PricedArticle } from "./calculation";
import type { CalculationValues } from "./calculationValues";
import type { OfferLine } from "./lines";

export interface ServiceInput extends SubmitService {
  /** The shipped one it was made from, for its typical positions. */
  origin: string;
  /** „Heizlast“ and „kW“, as they were when the offer began. */
  label: string;
  unit: string;
  units: number | null;
  /** Null: as many as usual, see `usualPositionQuantity`. */
  positions: { id: string; quantity: number | null }[];
  articles: ChosenArticle[];
}

export interface ServicesInput {
  /** Every service except Photovoltaik. */
  services?: ServiceInput[];
  /** Photovoltaik is part of it as well, under this name; null: it is not. */
  plant?: SubmitService | null;
}

/** All of them in the order of the offer; [] for Photovoltaik alone. */
export const servicesOfInput = ({
  services,
  plant,
}: ServicesInput): SubmitService[] =>
  services?.length
    ? [...(plant ? [plant] : []), ...services].map(({ key, name }) => ({
        key,
        name,
      }))
    : [];

/** Parts of a plant that stand in the offer as a service of their own. */
export const withoutOwnServices = <K extends string>(
  components: readonly K[],
  services: readonly Pick<ServiceInput, "key" | "origin">[]
): K[] =>
  components.filter(
    (component) =>
      !services.some(({ key, origin }) => (origin || key) === component)
  );

/** Articles of all parts, to load their prices. */
export const articleIdsOf = ({
  articles,
  services = [],
}: ServicesInput & { articles: readonly ChosenArticle[] }): string[] =>
  Array.from(
    new Set(
      [...articles, ...services.flatMap((service) => service.articles)].map(
        ({ articleId }) => articleId
      )
    )
  );

/* ------------------------------------------------------------------ */
/* Reading what was typed                                               */
/* ------------------------------------------------------------------ */

const MAX_UNITS = 1_000_000;
const MAX_ARTICLES = 100;

const readService = (value: unknown): SubmitService | null => {
  if (!isObject(value) || !isServiceKey(value.key)) return null;
  const name = readText(value.name).slice(0, SERVICE_LIMITS.name);
  return { key: value.key, name: name || value.key };
};

/** {} without a service of its own. `number` notes what it cannot read. */
export function readServicesInput(
  raw: Record<string, unknown>,
  number: (place: string, value: unknown, max: number) => number | null
): ServicesInput {
  const seen = new Set<string>();
  const once = (key: string) => !seen.has(key) && !!seen.add(key);
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter(isObject) : [];
  const plant = readService(raw.plant);
  if (plant) seen.add(plant.key);
  const services = list(raw.services)
    .slice(0, SERVICE_LIMITS.services)
    .flatMap((row): ServiceInput[] => {
      const service = readService(row);
      if (!service || !once(service.key)) return [];
      const place = `services.${service.key}`;
      return [
        {
          ...service,
          origin: isServiceKey(row.origin) ? row.origin : "",
          label: readText(row.label).slice(0, SERVICE_LIMITS.name),
          unit: readText(row.unit).slice(0, SERVICE_LIMITS.unit),
          units: number(`${place}.units`, row.units, MAX_UNITS) || null,
          positions: list(row.positions)
            .filter(
              ({ id }) =>
                /^[a-z0-9-]{1,30}$/.test(readText(id)) &&
                once(`${service.key} ${readText(id)}`)
            )
            .slice(0, POSITION_LIMITS.positions)
            .map(({ id, quantity }) => ({
              id: readText(id),
              quantity:
                number(
                  `${place}.positions.${readText(id)}`,
                  quantity,
                  MAX_UNITS
                ) || null,
            })),
          articles: list(row.articles)
            .filter(
              ({ articleId }) =>
                isDocumentId(articleId) && once(`${service.key} ${articleId}`)
            )
            .slice(0, MAX_ARTICLES)
            .map(({ articleId, quantity }) => ({
              articleId: articleId as string,
              quantity:
                number(`${place}.articles.${articleId}`, quantity, MAX_UNITS) ||
                null,
            })),
        },
      ];
    });
  return services.length ? { services, plant } : {};
}

/* ------------------------------------------------------------------ */
/* Calculating                                                          */
/* ------------------------------------------------------------------ */

/** As many as the service needs; null: somebody has to say it. */
export function usualPositionQuantity(
  { unit }: Pick<ServicePosition, "unit">,
  { units }: Pick<ServiceInput, "units">
): number | null {
  if (unit === "measure") return units;
  return unit === "piece" || unit === "flat" ? 1 : null;
}

/** One wallbox for each: the only goods that are counted like the service. */
export const usualArticleQuantity = (
  article: Pick<PricedArticle, "unit" | "goodsGroup">,
  { origin, key, units }: Pick<ServiceInput, "origin" | "key" | "units">
): number =>
  article.unit === "piece" &&
  article.goodsGroup === "wallboxes" &&
  (origin || key) === "wallbox"
    ? (units ?? 1)
    : 1;

/** „Stück“ as we write it on offers; null for „kW“ and everything else. */
const UNIT_WORDS: [RegExp, Unit][] = [
  [/^(stück|stk\.?)$/i, "piece"],
  [/^(m|meter|laufmeter|lfm\.?)$/i, "metre"],
  [/^kwp$/i, "kwp"],
  [/^km$/i, "km"],
];
export const unitOfMeasure = (words: string): Unit | null =>
  isHourUnit("measure", words)
    ? "hour"
    : (UNIT_WORDS.find(([pattern]) => pattern.test(words.trim()))?.[1] ?? null);

export const positionLineId = (serviceKey: string, positionId: string) =>
  `s:${serviceKey}:p:${positionId}`;
export const articleLineId = (serviceKey: string, articleId: string) =>
  `s:${serviceKey}:a:${articleId}`;

/** What calculation.ts makes a line of. */
export interface ServiceLineDraft extends Pick<
  OfferLine,
  "id" | "group" | "description" | "type" | "quantity" | "unit"
> {
  service: string;
  purchaseCents: number | null;
  price: Provenance | null;
}

interface Tools {
  values: CalculationValues;
  articles: readonly PricedArticle[];
  /** What the offer contains: „Nur Material“ has no work. */
  groups: readonly OfferGroup[];
  add: (draft: ServiceLineDraft) => void;
  addArticle: (
    article: PricedArticle,
    quantity: number,
    place: { id: string; service: string }
  ) => void;
  miss: (what: string, where: MissingValue["where"]) => void;
  note: (words: string) => void;
}

const decimal = (value: number) => String(value).replace(".", ",");

export function addServiceLines(
  service: ServiceInput,
  { values, articles, groups, add, addArticle, miss, note }: Tools
): void {
  const { key, name, unit: measureUnit, units } = service;
  const prices = pricesOf(service, values.services);
  const chosen = service.articles.flatMap(({ articleId, quantity }) => {
    const article = articles.find(({ _id }) => _id === articleId);
    return article && groups.includes(article.group)
      ? [{ article, quantity }]
      : [];
  });
  for (const { article, quantity } of chosen) {
    addArticle(article, quantity ?? usualArticleQuantity(article, service), {
      id: articleLineId(key, article._id),
      service: key,
    });
  }

  // In the order of the list, whichever was chosen first.
  const known = prices.positions.filter(({ id }) =>
    service.positions.some((entry) => entry.id === id)
  );
  if (known.length < service.positions.length) {
    note(`Bei „${name}“ gibt es eine gewählte Position nicht mehr.`);
  }
  for (const position of known) {
    if (!groups.includes(position.group)) continue;
    if (
      position.goods &&
      chosen.some(({ article }) => article.goodsGroup === position.goods)
    ) {
      continue;
    }
    const typed = service.positions.find(({ id }) => id === position.id);
    const quantity =
      typed?.quantity ?? usualPositionQuantity(position, service);
    if (!quantity) {
      if (position.unit === "measure") {
        miss(`Angabe für „${name}“: ${service.label || "Umfang"}`, "input");
      } else miss(`Menge für „${position.name}“ (${name})`, "input");
      continue;
    }
    const cost = unitCost(position, measureUnit, values.check.hourCents);
    if (cost.lacks === "price") {
      miss(
        position.goods
          ? `Artikel oder Preis für „${position.name}“ (${name})`
          : `Preis für „${position.name}“ (${name})`,
        "values"
      );
    } else if (cost.lacks === "hourPrice") miss("Stundensatz", "values");

    // „kW“ is no unit of an offer: one amount for all of them together.
    const unit =
      position.unit === "measure" ? unitOfMeasure(measureUnit) : position.unit;
    add({
      id: positionLineId(key, position.id),
      service: key,
      group: position.group,
      description: position.name,
      type: unit ? "" : `für ${decimal(quantity)} ${measureUnit}`.trim(),
      quantity: unit ? quantity : 1,
      unit: unit ?? "flat",
      purchaseCents:
        cost.cents === null || unit
          ? cost.cents
          : timesCents(cost.cents, quantity),
      price: priceSource(position, {
        source: prices.provenance,
        hourly: cost.usesHours ? (values.provenance.check ?? null) : null,
      }),
    });
  }
  if (!service.positions.length && !chosen.length && units === null) {
    miss(`Positionen für „${name}“`, "input");
  }
}

/** An assumed hourly rate makes the price an assumption as well. */
function priceSource(
  { name }: Pick<ServicePosition, "name">,
  { source, hourly }: { source: Provenance | null; hourly: Provenance | null }
): Provenance | null {
  const main = source ?? hourly;
  if (!main) return null;
  const all = [source, hourly].filter((entry) => entry !== null);
  return {
    source: `${main.source}: ${name}`.slice(0, 200),
    assumed: all.some(({ assumed }) => assumed),
    // As old as the older of both.
    asOf: all.map(({ asOf }) => asOf).sort()[0],
  };
}
