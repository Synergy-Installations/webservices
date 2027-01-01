/**
 * „Typische Positionen“: what an offer for a service usually consists of, and
 * what each costs the company: material and working time per unit. Pure.
 *
 * Delivered with names only. No price and no working time is part of the
 * code; what is missing, the calculation names.
 */
import {
  GOODS_GROUPS,
  type GoodsGroup,
  isKeyOf,
  OFFER_GROUPS,
  type OfferGroup,
} from "../material/groups";
import { isObject, readNumber, readText } from "../platform/inputs";
import {
  formatCents,
  isCents,
  parseEuro,
  sumCents,
  timesCents,
} from "../platform/money";
import {
  describeProvenance,
  parseProvenance,
  type Provenance,
} from "../platform/provenance";
import { isServiceKey, type Service } from "./definition";
import type { ShippedKey } from "./shipped";

/** What a position is counted in. */
export const POSITION_UNITS = {
  piece: "Stück",
  hour: "Stunde",
  metre: "Meter",
  flat: "Pauschale",
  measure: "Kennzahl der Leistung",
} as const;
export type PositionUnit = keyof typeof POSITION_UNITS;

export interface ServicePosition {
  /** Stays the same when it is renamed. */
  id: string;
  name: string;
  /** The part of the offer; it decides which Aufschlag counts. */
  group: OfferGroup;
  unit: PositionUnit;
  /** Material and what others charge, per unit; null: not entered. */
  cents: number | null;
  /** Working time of all persons together, per unit; null: not entered. */
  hours: number | null;
  /** An article of this kind takes its place. */
  goods: GoodsGroup | null;
  /** Part of most offers: chosen from the start. */
  usual: boolean;
}

export interface ServicePrices {
  positions: ServicePosition[];
  /** Where the numbers are from; null while there are none. */
  provenance: Provenance | null;
}
/** By the key of the service; only those somebody has saved. */
export type PricesByService = Record<string, ServicePrices>;

export const POSITION_LIMITS = {
  positions: 60,
  name: 120,
  hours: 1_000,
} as const;

// --- What is delivered ---------------------------------------------------

type Shipped = [
  id: string,
  name: string,
  group: OfferGroup,
  unit: PositionUnit,
  more?: { goods?: GoodsGroup; rare?: true },
];

const SMALL_PARTS: Shipped = [
  "kleinmaterial",
  "Kleinmaterial",
  "smallParts",
  "flat",
];
const START_UP: Shipped = [
  "inbetriebnahme",
  "Inbetriebnahme und Einweisung",
  "labour",
  "flat",
];
const GRID: Shipped = [
  "anmeldung",
  "Anmeldung beim Netzbetreiber",
  "organisation",
  "flat",
];

/** Photovoltaik has its own calculation, by kWp. */
const SHIPPED: Partial<Record<ShippedKey, readonly Shipped[]>> = {
  speicher: [
    ["geraet", "Stromspeicher", "material", "piece", { goods: "storage" }],
    ["kabel", "Kabel und Leitungen", "material", "metre", { goods: "cables" }],
    [
      "notstrom",
      "Umschaltung für Notstrom",
      "material",
      "piece",
      { rare: true },
    ],
    ["montage", "Speicher aufstellen und anschließen", "labour", "flat"],
    [
      "zaehlerkasten",
      "Anpassung im Zählerkasten",
      "labour",
      "flat",
      { rare: true },
    ],
    START_UP,
    GRID,
    SMALL_PARTS,
  ],
  waermepumpe: [
    ["geraet", "Wärmepumpe", "material", "piece", { goods: "heatPumps" }],
    ["warmwasser", "Warmwasserspeicher", "material", "piece", { rare: true }],
    ["puffer", "Pufferspeicher", "material", "piece", { rare: true }],
    ["rohre", "Rohre und Dämmung", "material", "metre"],
    ["fundament", "Fundament oder Konsole", "labour", "flat"],
    ["montage", "Wärmepumpe aufstellen und montieren", "labour", "flat"],
    ["hydraulik", "Anschluss an die Heizung", "labour", "flat"],
    ["elektro", "Elektrischer Anschluss", "labour", "flat"],
    [
      "altgeraet",
      "Alte Heizung ausbauen und entsorgen",
      "labour",
      "flat",
      { rare: true },
    ],
    START_UP,
    ["hebegeraet", "Kran oder Hebegerät", "transport", "flat", { rare: true }],
    [
      "heizlast",
      "Berechnung der Heizlast",
      "organisation",
      "flat",
      { rare: true },
    ],
    GRID,
    SMALL_PARTS,
  ],
  wallbox: [
    ["geraet", "Wallbox", "material", "measure", { goods: "wallboxes" }],
    ["kabel", "Zuleitung", "material", "metre", { goods: "cables" }],
    [
      "schutz",
      "Absicherung im Zählerkasten",
      "material",
      "measure",
      { goods: "protection" },
    ],
    ["montage", "Wallbox montieren und anschließen", "labour", "measure"],
    ["leitung", "Zuleitung verlegen", "labour", "metre"],
    ["graben", "Grabarbeiten", "labour", "metre", { rare: true }],
    ["pruefung", "Prüfung mit Protokoll", "labour", "flat"],
    GRID,
    SMALL_PARTS,
  ],
  klima: [
    [
      "geraet",
      "Klimaanlage mit Innen- und Außengerät",
      "material",
      "piece",
      { goods: "airConditioners" },
    ],
    [
      "kaelteleitung",
      "Kältemittelleitung mit Dämmung",
      "material",
      "metre",
      { goods: "refrigerantLines" },
    ],
    ["innen", "Innengerät montieren", "labour", "measure"],
    ["aussen", "Außengerät montieren", "labour", "piece"],
    ["leitung", "Leitungen verlegen", "labour", "metre"],
    ["bohrung", "Durchbruch durch die Wand", "labour", "measure"],
    ["ablauf", "Ablauf für Kondenswasser", "labour", "measure"],
    ["elektro", "Elektrischer Anschluss", "labour", "flat"],
    START_UP,
    SMALL_PARTS,
  ],
  elektro: [
    ["arbeit", "Arbeitszeit", "labour", "measure"],
    [
      "material",
      "Elektromaterial",
      "material",
      "flat",
      { goods: "electrical" },
    ],
    ["kabel", "Kabel", "material", "metre", { goods: "cables", rare: true }],
    ["pruefung", "Prüfung mit Protokoll", "labour", "flat", { rare: true }],
    SMALL_PARTS,
  ],
};

/** Without prices; [] for a service the company made itself. */
export const shippedPositions = (origin: string): ServicePosition[] =>
  (
    (Object.prototype.hasOwnProperty.call(SHIPPED, origin) &&
      SHIPPED[origin as ShippedKey]) ||
    []
  ).map(([id, name, group, unit, more]) => ({
    id,
    name,
    group,
    unit,
    cents: null,
    hours: null,
    goods: more?.goods ?? null,
    usual: !more?.rare,
  }));

/** What the company saved, else what is delivered for the service. */
export const pricesOf = (
  { key, origin }: Pick<Service, "key" | "origin">,
  prices: PricesByService | undefined
): ServicePrices =>
  (prices && Object.prototype.hasOwnProperty.call(prices, key)
    ? prices[key]
    : null) ?? {
    positions: shippedPositions(origin || key),
    provenance: null,
  };

// --- What a unit costs ---------------------------------------------------

const HOUR_WORDS = /^(h|std\.?|stunden?)$/i;

/** „Stunden“, „h“: then the hourly rate is the price, if there is no other. */
export const isHourUnit = (
  unit: PositionUnit,
  /** „Stück“, „kW“: what the service is measured in. */
  measureUnit: string
): boolean =>
  unit === "hour" || (unit === "measure" && HOUR_WORDS.test(measureUnit));

export type UnitCost =
  | { cents: number; usesHours: boolean; lacks: null }
  | { cents: null; usesHours: boolean; lacks: "price" | "hourPrice" };

/** Material plus working time at the hourly rate. Never guesses. */
export function unitCost(
  { cents, hours, unit }: Pick<ServicePosition, "cents" | "hours" | "unit">,
  measureUnit: string,
  hourCents: number | null
): UnitCost {
  const time =
    hours ?? (cents === null && isHourUnit(unit, measureUnit) ? 1 : 0);
  const usesHours = time > 0;
  if (cents === null && !usesHours) {
    return { cents: null, usesHours, lacks: "price" };
  }
  if (usesHours && hourCents === null) {
    return { cents: null, usesHours, lacks: "hourPrice" };
  }
  return {
    cents: sumCents([
      cents ?? 0,
      usesHours ? timesCents(hourCents as number, time) : 0,
    ]),
    usesHours,
    lacks: null,
  };
}

// --- Reading what was typed ----------------------------------------------

/** Sentences by the place of the field: „positions.0.cents“, „source“. */
export type PositionErrors = Record<string, string>;

const POSITION_ID = /^[a-z0-9][a-z0-9-]{0,29}$/;

export function parseServicePrices(
  body: unknown,
  today?: string
): { value: ServicePrices } | { errors: PositionErrors } {
  const input = isObject(body) ? body : {};
  const errors: PositionErrors = {};
  const isBlank = (value: unknown) =>
    typeof value !== "number" && readText(value) === "";
  const ids = new Set<string>();
  const rows = (Array.isArray(input.positions) ? input.positions : []).filter(
    isObject
  );
  if (rows.length > POSITION_LIMITS.positions) {
    errors.positions = `Es sind höchstens ${POSITION_LIMITS.positions} Positionen möglich.`;
  }
  const positions = rows
    .slice(0, POSITION_LIMITS.positions)
    .map((row, index): ServicePosition => {
      const place = `positions.${index}`;
      const id = readText(row.id);
      if (!POSITION_ID.test(id) || ids.has(id)) {
        errors[`${place}.name`] =
          "Diese Position bitte löschen und neu anlegen.";
      }
      ids.add(id);
      const name = readText(row.name).replace(/\s+/g, " ");
      if (!name) {
        errors[`${place}.name`] = "Bitte eintragen, was das ist.";
      } else if (name.length > POSITION_LIMITS.name) {
        errors[`${place}.name`] =
          `Bitte höchstens ${POSITION_LIMITS.name} Zeichen.`;
      }
      let cents: number | null = null;
      if (!isBlank(row.cents)) {
        cents = isCents(row.cents) ? row.cents : parseEuro(row.cents);
        if (cents === null || cents < 0) {
          errors[`${place}.cents`] =
            "Bitte einen Betrag eintragen, zum Beispiel 12,50.";
          cents = null;
        }
      }
      let hours: number | null = null;
      if (!isBlank(row.hours)) {
        hours = readNumber(row.hours);
        if (hours === null || hours < 0 || hours > POSITION_LIMITS.hours) {
          errors[`${place}.hours`] = "Bitte eine Zahl eintragen.";
          hours = null;
        }
      }
      if (!isKeyOf(OFFER_GROUPS, row.group)) {
        errors[`${place}.group`] = "Bitte einen Teil des Angebots wählen.";
      }
      if (!isKeyOf(POSITION_UNITS, row.unit)) {
        errors[`${place}.unit`] = "Bitte eine Einheit wählen.";
      }
      return {
        id,
        name,
        group: isKeyOf(OFFER_GROUPS, row.group) ? row.group : "labour",
        unit: isKeyOf(POSITION_UNITS, row.unit) ? row.unit : "flat",
        cents,
        hours,
        goods: isKeyOf(GOODS_GROUPS, row.goods) ? row.goods : null,
        usual: row.usual === true,
      };
    });
  if (Object.keys(errors).length) return { errors };
  if (!hasNumbers(positions)) return { value: { positions, provenance: null } };
  const provenance = parseProvenance(input.provenance, today);
  return "error" in provenance
    ? { errors: { source: provenance.error } }
    : { value: { positions, provenance: provenance.value } };
}

/** Has somebody entered a price or a working time? */
export const hasNumbers = (positions: readonly ServicePosition[]): boolean =>
  positions.some(({ cents, hours }) => cents !== null || hours !== null);

/** Whatever the database holds; undefined while nobody has saved anything. */
export function readPricesByService(
  stored: unknown
): PricesByService | undefined {
  const prices = Object.entries(isObject(stored) ? stored : {}).flatMap(
    ([key, value]): [string, ServicePrices][] => {
      if (!isServiceKey(key) || !isObject(value)) return [];
      // An emptied list is one as well.
      if (!Array.isArray(value.positions)) return [];
      // A clock that is a day off must not empty the list.
      const read = parseServicePrices(value, "9999-12-31");
      return "value" in read ? [[key, read.value]] : [];
    }
  );
  return prices.length ? Object.fromEntries(prices) : undefined;
}

// --- In words ------------------------------------------------------------

const decimal = (value: number) => String(value).replace(".", ",");

/** „12,50 €, 1,5 Stunden je Meter“ */
export const positionWords = ({
  cents,
  hours,
  unit,
}: Pick<ServicePosition, "cents" | "hours" | "unit">): string => {
  const parts = [
    cents === null ? "" : formatCents(cents),
    hours === null ? "" : `${decimal(hours)} h`,
  ].filter(Boolean);
  return parts.length
    ? `${parts.join(" und ")} je ${POSITION_UNITS[unit]}`
    : "ohne Preis";
};

/** What a save changed, for the Änderungsprotokoll and the „Verlauf“. */
export function positionChanges(
  name: string,
  before: ServicePrices | undefined,
  after: ServicePrices | undefined
): { key: string; before: string | null; after: string | null }[] {
  const words = (prices: ServicePrices | undefined) =>
    new Map([
      ...(prices?.positions ?? []).map((position): [string, string] => [
        position.id,
        `${position.name}: ${positionWords(position)}, ${OFFER_GROUPS[position.group]}${position.usual ? "" : ", nur auf Wahl"}`,
      ]),
      ...(prices?.provenance
        ? [["source", describeProvenance(prices.provenance)] as const]
        : []),
    ]);
  const was = words(before);
  const is = words(after);
  return Array.from(
    new Set([...Array.from(was.keys()), ...Array.from(is.keys())])
  )
    .map((id) => ({
      key: id === "source" ? `${name}: Quelle` : `${name}: Position`,
      before: was.get(id) ?? null,
      after: is.get(id) ?? null,
    }))
    .filter((change) => change.before !== change.after);
}
