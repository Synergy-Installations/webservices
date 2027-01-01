/**
 * Prices of a dealer out of a table: which column is what, and what each row
 * would change. Pure; the server applies it (articleStore.ts).
 *
 * Nothing is guessed: a row that is not clear says why and changes nothing.
 */
import { isObject, readText } from "../platform/inputs";
import { isCents, parseEuro } from "../platform/money";
import { parseProvenance, Provenance } from "../platform/provenance";
import { ARTICLE_LIMITS } from "./article";
import {
  GOODS_GROUPS,
  GoodsGroup,
  isKeyOf,
  OFFER_GROUPS,
  OfferGroup,
  Unit,
  UNITS,
} from "./groups";
import { PRICE_SOURCES, PriceSourceKey, PriceTable } from "./priceSource";

export const IMPORT_FIELDS = {
  name: { label: "Bezeichnung", required: true },
  price: { label: "Einkaufspreis", required: true },
  number: { label: "Artikelnummer", required: false },
  unit: { label: "Einheit", required: false },
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;

/** The name of the column for each field; null: not in the list. */
export type ColumnMapping = Record<ImportField, string | null>;

/** Words dealers use for a column, in the order they are looked for. */
const COLUMN_WORDS: Record<ImportField, RegExp[]> = {
  number: [
    /^(artikel|art|bestell|material|produkt)[\s.-]*(nr|nummer|no|code)/i,
    /^(artikelnr|sku|nr|nummer|ean)\b/i,
  ],
  price: [
    /(netto|einkaufs?|ek|händler)[\s-]*preis/i,
    /preis.*netto|^ek\b/i,
    /preis|price/i,
  ],
  name: [
    /bezeichnung|artikelname|produktname/i,
    /^(artikel|produkt|name|type|typ|beschreibung|description)$/i,
    /beschreibung|artikel|produkt|name/i,
  ],
  unit: [/^(einheit|me|mengeneinheit|unit|eh)$/i],
};

/** A first guess; the office can change it. */
export function suggestMapping(columns: readonly string[]): ColumnMapping {
  const taken = new Set<string>();
  const mapping: ColumnMapping = {
    name: null,
    price: null,
    number: null,
    unit: null,
  };
  for (const field of ["number", "price", "name", "unit"] as const) {
    for (const word of COLUMN_WORDS[field]) {
      const found = columns.find(
        (column) => !taken.has(column) && word.test(column)
      );
      if (!found) continue;
      mapping[field] = found;
      taken.add(found);
      break;
    }
  }
  return mapping;
}

/** The mapping used last time, if the list still has these columns. */
export function reuseMapping(
  columns: readonly string[],
  remembered: ColumnMapping | null
): ColumnMapping {
  const suggested = suggestMapping(columns);
  if (!remembered) return suggested;
  const fits = (Object.keys(IMPORT_FIELDS) as ImportField[]).every(
    (field) => !remembered[field] || columns.includes(remembered[field]!)
  );
  return fits ? remembered : suggested;
}

/** What the list does not say about a new article. */
export interface ImportDefaults {
  goodsGroup: GoodsGroup;
  group: OfferGroup;
  unit: Unit;
}

export interface PriceImportInput {
  kind: PriceSourceKey;
  content: string;
  mapping: ColumnMapping;
  defaults: ImportDefaults;
  provenance: Provenance;
  /** Unclear rows the office has checked, by their number in the file. */
  accepted: number[];
}

export function parseMapping(value: unknown): ColumnMapping {
  const input = isObject(value) ? value : {};
  const column = (field: ImportField) => readText(input[field]) || null;
  return {
    name: column("name"),
    price: column("price"),
    number: column("number"),
    unit: column("unit"),
  };
}

/** The checked request of the page, or a sentence. */
export function parsePriceImport(
  body: unknown,
  today?: string
): { value: PriceImportInput } | { error: string } {
  const input = isObject(body) ? body : {};
  if (!isKeyOf(PRICE_SOURCES, input.kind)) {
    return { error: "Bitte eine Datei wählen oder Zellen einfügen." };
  }
  const mapping = parseMapping(input.mapping);
  for (const field of ["name", "price"] as const) {
    if (!mapping[field]) {
      return {
        error: `Bitte wählen, in welcher Spalte „${IMPORT_FIELDS[field].label}“ steht.`,
      };
    }
  }
  const chosen = Object.values(mapping).filter(Boolean);
  if (new Set(chosen).size !== chosen.length) {
    return { error: "Eine Spalte ist zweimal gewählt." };
  }
  const defaults = isObject(input.defaults) ? input.defaults : {};
  if (
    !isKeyOf(GOODS_GROUPS, defaults.goodsGroup) ||
    !isKeyOf(OFFER_GROUPS, defaults.group) ||
    !isKeyOf(UNITS, defaults.unit)
  ) {
    return {
      error:
        "Bitte Warengruppe, Teil des Angebots und Einheit für neue Artikel wählen.",
    };
  }
  const provenance = parseProvenance(input.provenance, today);
  if ("error" in provenance) return provenance;
  return {
    value: {
      kind: input.kind,
      content: typeof input.content === "string" ? input.content : "",
      mapping,
      defaults: {
        goodsGroup: defaults.goodsGroup,
        group: defaults.group,
        unit: defaults.unit,
      },
      provenance: provenance.value,
      accepted: Array.isArray(input.accepted)
        ? input.accepted.filter((row): row is number => Number.isInteger(row))
        : [],
    },
  };
}

/* ------------------------------------------------------------------ */
/* Reading a price                                                      */
/* ------------------------------------------------------------------ */

type DecimalMark = "comma" | "dot";

/**
 * Comma or dot before the cents, looked up in the whole column: „1.234“
 * alone could be both. Without any hint it is the German way.
 */
export function detectDecimalMark(values: readonly string[]): DecimalMark {
  let commas = 0;
  let dots = 0;
  for (const value of values) {
    const last = /[.,](?=[^.,]*$)/.exec(value)?.[0];
    if (!last) continue;
    if (value.includes(",") && value.includes(".")) {
      if (last === ",") commas += 1;
      else dots += 1;
    } else if (/[.,]\d{1,2}\D*$/.test(value)) {
      if (last === ",") commas += 1;
      else dots += 1;
    }
  }
  return dots > commas ? "dot" : "comma";
}

/** Cents, or a sentence why the text is no price. */
export function readPrice(
  text: string,
  mark: DecimalMark
): { cents: number } | { error: string } {
  const compact = text.replace(/€|EUR|\s|'/gi, "").replace(/,(-|–)+$/, "");
  if (!compact) return { error: "Kein Preis in der Liste." };
  const german =
    mark === "comma" ? compact : compact.replace(/,/g, "").replace(".", ",");
  // „0,1850“ is 0,19 only by rounding, and that is not ours to decide.
  const trimmed = german.replace(/(,\d{2})0+$/, "$1");
  const cents = parseEuro(trimmed);
  if (cents === null) {
    return {
      error: /^-?[\d.]+,\d{3,}$/.test(trimmed)
        ? "Der Preis hat mehr als zwei Stellen nach dem Komma."
        : `„${text.slice(0, 40)}“ ist kein Preis.`,
    };
  }
  if (cents <= 0) return { error: "Der Preis ist nicht über 0." };
  return { cents };
}

const UNIT_WORDS: Record<Unit, RegExp> = {
  piece: /^(st|stk|stck|stück|pc|pcs|piece|ea)\.?$/i,
  kwp: /^kwp$/i,
  metre: /^(m|lfm|meter|mtr|laufmeter)\.?$/i,
  km: /^km$/i,
  hour: /^(h|std|stunde|stunden)\.?$/i,
  flat: /^(pa|psch|pauschal|pauschale)\.?$/i,
};

export const readUnit = (text: string): Unit | null =>
  (Object.keys(UNIT_WORDS) as Unit[]).find((unit) =>
    UNIT_WORDS[unit].test(text.trim())
  ) ?? null;

/* ------------------------------------------------------------------ */
/* What would change                                                    */
/* ------------------------------------------------------------------ */

/** An article of this dealer as it is now. */
export interface KnownArticle {
  _id: string;
  number: string;
  name: string;
  unit: Unit;
  cents: number | null;
}

export const IMPORT_STATES = {
  new: "Neu",
  changed: "Geändert",
  same: "Unverändert",
  unclear: "Unklar",
} as const;
export type ImportState = keyof typeof IMPORT_STATES;

export interface ImportRow {
  /** In the file, from 1. */
  row: number;
  state: ImportState;
  number: string;
  name: string;
  unit: Unit;
  cents: number | null;
  /** The article it belongs to; null for a new one. */
  articleId: string | null;
  beforeCents: number | null;
  /** Why it is unclear. */
  reason: string | null;
  /** Unclear, but the office can say that it is right. */
  canAccept: boolean;
}

/** From here on a change looks like another unit or a slip. */
const BIG_CHANGE = 2;

const plainText = (text: string) =>
  text.replace(/\s+/g, " ").trim().toLowerCase();

/** A list can have thousands of rows: each is looked up, not searched for. */
function byText(
  articles: readonly KnownArticle[],
  field: "number" | "name"
): (text: string) => KnownArticle[] {
  const found = new Map<string, KnownArticle[]>();
  for (const article of articles) {
    const key = plainText(article[field]);
    const same = found.get(key);
    if (same) same.push(article);
    else found.set(key, [article]);
  }
  return (text) => found.get(plainText(text)) ?? [];
}

export function compareRows(
  table: PriceTable,
  {
    mapping,
    defaults,
    accepted,
  }: Pick<PriceImportInput, "mapping" | "defaults" | "accepted">,
  articles: readonly KnownArticle[]
): { rows: ImportRow[] } | { error: string } {
  const indexOf = {} as Record<ImportField, number>;
  for (const field of Object.keys(IMPORT_FIELDS) as ImportField[]) {
    const column = mapping[field];
    indexOf[field] = column === null ? -1 : table.columns.indexOf(column);
    if (column !== null && indexOf[field] < 0) {
      return { error: `Die Spalte „${column}“ gibt es in der Liste nicht.` };
    }
  }
  const cell = (cells: string[], field: ImportField) =>
    indexOf[field] < 0 ? "" : (cells[indexOf[field]] ?? "").trim();
  const mark = detectDecimalMark(
    table.rows.map(({ cells }) => cell(cells, "price"))
  );

  const keyOf = (number: string, name: string) =>
    number
      ? `number:${number.toLowerCase()}`
      : `name:${name.replace(/\s+/g, " ").toLowerCase()}`;
  const seen = new Map<string, number>();
  for (const { cells } of table.rows) {
    const key = keyOf(cell(cells, "number"), cell(cells, "name"));
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }

  const withNumber = byText(articles, "number");
  const withName = byText(articles, "name");
  const isAccepted = new Set(accepted);
  const rows = table.rows.map(({ number: row, cells }): ImportRow => {
    const number = cell(cells, "number");
    const name = cell(cells, "name");
    const unitText = cell(cells, "unit");
    const byNumber = number ? withNumber(number) : [];
    const matches = byNumber.length
      ? byNumber
      : withName(name).filter((article) => !number || !article.number);
    const article = matches.length === 1 ? matches[0] : null;
    const unit =
      readUnit(unitText) ??
      (unitText ? null : (article?.unit ?? defaults.unit));
    const price = readPrice(cell(cells, "price"), mark);
    const cents = "cents" in price ? price.cents : null;
    const beforeCents = article?.cents ?? null;

    const base = {
      row,
      number,
      name,
      unit: unit ?? article?.unit ?? defaults.unit,
      cents,
      articleId: article?._id ?? null,
      beforeCents,
    };
    const unclear = (reason: string, canAccept = false): ImportRow => ({
      ...base,
      state: "unclear",
      reason,
      canAccept,
    });
    const state: ImportState = !article
      ? "new"
      : beforeCents === cents
        ? "same"
        : "changed";
    const clear: ImportRow = { ...base, state, reason: null, canAccept: false };

    if ("error" in price) return unclear(price.error);
    if (!name && !article) return unclear("Die Bezeichnung fehlt.");
    if (
      name.length > ARTICLE_LIMITS.name ||
      number.length > ARTICLE_LIMITS.number
    ) {
      return unclear("Bezeichnung oder Artikelnummer ist zu lang.");
    }
    if ((seen.get(keyOf(number, name)) ?? 0) > 1) {
      return unclear("Der Artikel steht mehrmals in der Liste.");
    }
    if (matches.length > 1) {
      return unclear("Es gibt mehrere Artikel mit diesem Namen.");
    }
    if (isAccepted.has(row)) return clear;
    if (!unit) {
      return unclear(
        `Die Einheit „${unitText.slice(0, 20)}“ ist nicht bekannt. Eingetragen wird „${UNITS[base.unit]}“.`,
        true
      );
    }
    if (article && article.unit !== unit) {
      return unclear(
        `In der Liste steht „${UNITS[unit]}“, beim Artikel „${UNITS[article.unit]}“. Der Artikel behält seine Einheit.`,
        true
      );
    }
    if (
      isCents(beforeCents) &&
      beforeCents > 0 &&
      cents !== null &&
      (cents >= beforeCents * BIG_CHANGE || cents * BIG_CHANGE <= beforeCents)
    ) {
      return unclear("Der Preis ist ganz anders als bisher.", true);
    }
    return clear;
  });
  return { rows };
}

export const countStates = (
  rows: readonly ImportRow[]
): Record<ImportState, number> => {
  const counts = { new: 0, changed: 0, same: 0, unclear: 0 };
  for (const { state } of rows) counts[state] += 1;
  return counts;
};
