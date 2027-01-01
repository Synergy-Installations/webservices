/** Words that partners, articles, offers and material lists share. Pure. */

/** Parts of an offer, in the order they stand in it. */
export const OFFER_GROUPS = {
  material: "Material",
  labour: "Bauleistung",
  transport: "Transport",
  organisation: "Organisation",
  smallParts: "Kleinmaterial",
} as const;
export type OfferGroup = keyof typeof OFFER_GROUPS;

/** Units a quantity is counted in. */
export const UNITS = {
  piece: "Stück",
  kwp: "kWp",
  metre: "m",
  km: "km",
  hour: "h",
  flat: "pauschal",
} as const;
export type Unit = keyof typeof UNITS;

/** What a dealer sells or a Subfirma does. */
export const GOODS_GROUPS = {
  modules: "Module",
  inverters: "Wechselrichter",
  storage: "Speicher",
  mounting: "Unterkonstruktion",
  optimizers: "Optimierer",
  protection: "Schutz und Schalter",
  cables: "Kabel",
  smallParts: "Kleinmaterial",
  wallboxes: "Wallboxen",
  heatPumps: "Wärmepumpen",
  airConditioners: "Klimageräte",
  refrigerantLines: "Kältemittelleitungen",
  electrical: "Elektromaterial",
  roofWork: "Dachmontage",
  electricalWork: "Elektroinstallation",
  transport: "Transport und Geräte",
  other: "Sonstiges",
} as const;
export type GoodsGroup = keyof typeof GOODS_GROUPS;

/** Only offered together with „Leistungen“. */
const GOODS_OF_SERVICES: readonly GoodsGroup[] = [
  "airConditioners",
  "refrigerantLines",
  "electrical",
];

/** What there is to choose; `kept`: what is stored already stays in the list. */
export const goodsGroups = (
  withServices: boolean,
  kept: readonly string[] = []
): Partial<Record<GoodsGroup, string>> =>
  Object.fromEntries(
    Object.entries(GOODS_GROUPS).filter(
      ([key]) =>
        withServices ||
        !GOODS_OF_SERVICES.includes(key as GoodsGroup) ||
        kept.includes(key)
    )
  );

/** Roofs an article fits; prices often depend on it. */
export const ROOF_TYPES = {
  trapezoid: "Trapezblech",
  standingSeam: "Blechfalz",
  shingle: "Schindel",
  tile: "Ziegel",
  corrugated: "Welldach",
  sandwich: "Sandwichdach",
  flat: "Flachdach",
  facade: "Fassade",
} as const;
export type RoofType = keyof typeof ROOF_TYPES;

/** Is it one of the keys of such a list? */
export const isKeyOf = <T extends object>(
  list: T,
  value: unknown
): value is keyof T & string =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(list, value);

/** The known keys of a list someone chose, each once and in our order. */
export const knownKeys = <T extends object>(
  list: T,
  chosen: unknown
): (keyof T & string)[] =>
  (Object.keys(list) as (keyof T & string)[]).filter(
    (key) => Array.isArray(chosen) && chosen.includes(key)
  );
