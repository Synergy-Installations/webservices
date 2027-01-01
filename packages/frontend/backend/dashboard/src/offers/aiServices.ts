/**
 * „Angebot mit Claude vorbereiten“ for services other than Photovoltaik:
 * which typical positions are needed, and how many. Claude gets their names,
 * never a price nor whether there is one; its keys are turned back into ours
 * here, and what it makes up is dropped. Pure.
 */
import { isObject, readText } from "../platform/inputs";
import {
  POSITION_UNITS,
  pricesOf,
  type PricesByService,
  type ServicePosition,
} from "../services/positions";
import type { CalculationInput, PricedArticle } from "./calculation";
import { COMPONENT_GOODS } from "./calculation";
import { type ServiceInput, servicesOfInput } from "./serviceCalculation";

interface Listed {
  service: string;
  position: ServicePosition;
}

export interface PositionsForClaude {
  /** „P3: Zuleitung verlegen (Wallbox, Meter)“, one per line. */
  list: string;
  byKey: ReadonlyMap<string, Listed>;
}

export function positionsForClaude(
  services: readonly ServiceInput[],
  prices: PricesByService | undefined
): PositionsForClaude {
  const all = services.flatMap((service) =>
    pricesOf(service, prices).positions.map((position) => ({
      service,
      position,
    }))
  );
  const named = all.map(({ service, position }, index) => ({
    key: `P${index + 1}`,
    service: service.key,
    position,
    line: `P${index + 1}: ${position.name} (${service.name}, ${
      position.unit === "measure"
        ? `je ${service.unit || "Einheit"}`
        : POSITION_UNITS[position.unit]
    })`,
  }));
  return {
    list: named.map(({ line }) => line).join("\n"),
    byKey: new Map(
      named.map(({ key, service, position }) => [key, { service, position }])
    ),
  };
}

/** Goods the chosen services need: their articles come first in the list. */
export const neededGoods = (
  {
    components,
    services = [],
  }: Pick<CalculationInput, "components" | "services">,
  prices: PricesByService | undefined
): Set<string> =>
  new Set<string>([
    ...components.map((component) => COMPONENT_GOODS[component]),
    ...services.flatMap((service) =>
      pricesOf(service, prices).positions.flatMap(({ goods }) => goods ?? [])
    ),
  ]);

const serviceList = (start: CalculationInput): string =>
  servicesOfInput(start)
    .map(({ key, name }) => `${key} = ${name}`)
    .join("; ");

/** What is asked in addition, in the words of the other rules. */
export const serviceRules = (start: CalculationInput): string => {
  const open = (start.services ?? [])
    .filter(({ label, unit }) => label || unit)
    .map(
      ({ key, name, label, unit }) =>
        `${key} = ${label || "Umfang"} von ${name}${unit ? ` in ${unit}` : ""}`
    );
  return `
- Der Auftrag besteht aus diesen Leistungen: ${serviceList(start)}.
- sizes: ${open.length ? `der Umfang, soweit er im Material steht: ${open.join("; ")}. 0, wenn er unbekannt ist.` : "[]"}
- positions: was aus der Liste der Positionen gebraucht wird, mit dem Schlüssel (zum Beispiel "P3") und der Menge in der Einheit der Position. Menge 0, wenn sie nicht aus dem Material hervorgeht. Nimm nur, was zu diesem Auftrag passt.
- Bei articles steht im Feld service, zu welcher Leistung der Artikel gehört.`;
};

/** Fields that only make sense with a plant on the roof. */
export const PLANT_FIELDS: readonly string[] = [
  "handover",
  "components",
  "kwp",
  "modules",
  "roofType",
  "surcharges",
  "effort",
  "electrical",
];

const rows = (properties: Record<string, unknown>) => ({
  type: "array",
  items: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
});

/** The schema with these services; without a plant, without its fields. */
export function serviceSchema(
  properties: Record<string, unknown>,
  start: CalculationInput
): Record<string, unknown> {
  const keys = servicesOfInput(start).map(({ key }) => key);
  const others = (start.services ?? []).map(({ key }) => key);
  return {
    ...Object.fromEntries(
      Object.entries(properties).filter(
        ([name]) => start.plant || !PLANT_FIELDS.includes(name)
      )
    ),
    articles: rows({
      key: { type: "string" },
      quantity: { type: "number" },
      service: { type: "string", enum: keys },
    }),
    sizes: rows({
      service: { type: "string", enum: others },
      units: { type: "number" },
    }),
    positions: rows({
      key: { type: "string" },
      quantity: { type: "number" },
    }),
  };
}

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const positive = (value: unknown): number | null =>
  typeof value === "number" && value > 0 && value <= 1_000_000
    ? Number(value.toFixed(3))
    : null;

/**
 * The services with what Claude read. What the Anfrage says by itself counts
 * before it. Positions it names replace the usual ones; none at all means it
 * did not understand, then the usual ones stay.
 */
export function readServiceAnswer(
  answer: Record<string, unknown>,
  start: CalculationInput,
  byKey: ReadonlyMap<string, PricedArticle>,
  positions: PositionsForClaude
): ServiceInput[] {
  return (start.services ?? []).map((service) => {
    const wanted = new Map<string, number | null>();
    for (const row of list(answer.positions)) {
      const found = positions.byKey.get(readText(row.key).toUpperCase());
      if (found?.service !== service.key || wanted.has(found.position.id)) {
        continue;
      }
      // Its size says how many of these there are.
      wanted.set(
        found.position.id,
        found.position.unit === "measure" ? null : positive(row.quantity)
      );
    }
    const articles = new Map<string, number | null>();
    for (const row of list(answer.articles)) {
      const article = byKey.get(readText(row.key).toUpperCase());
      if (
        row.service === service.key &&
        article &&
        !articles.has(article._id)
      ) {
        articles.set(article._id, positive(row.quantity));
      }
    }
    const size = list(answer.sizes).find((row) => row.service === service.key);
    return {
      ...service,
      units: service.units ?? positive(size?.units),
      positions: wanted.size
        ? Array.from(wanted, ([id, quantity]) => ({ id, quantity }))
        : service.positions,
      articles: Array.from(articles, ([articleId, quantity]) => ({
        articleId,
        quantity,
      })),
    };
  });
}
