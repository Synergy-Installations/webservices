/** Reading what someone typed or sent: small checks shared by all areas. */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Text without spaces at the ends; "" for anything else. */
export const readText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/** 3, „3“ or „3,5“; null if it is no number. Without thousands separators. */
export function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

/** Thousands in groups of three, as people write them in each language. */
const GROUPED = {
  de: { shape: /^-?[1-9]\d{0,2}([.\s'’]\d{3})+(,\d+)?$/, between: /[.\s'’]/g },
  en: { shape: /^-?[1-9]\d{0,2}([,\s'’]\d{3})+(\.\d+)?$/, between: /[,\s'’]/g },
} as const;

/**
 * A number somebody has typed as an answer: „4.350“ is four thousand, in
 * English "4,350". Not for fields we fill in ourselves, they hold "1.125".
 */
export function readTypedNumber(
  value: unknown,
  language: keyof typeof GROUPED = "de"
): number | null {
  if (typeof value !== "string") return readNumber(value);
  const text = value.trim();
  const { shape, between } = GROUPED[language];
  return readNumber(shape.test(text) ? text.replace(between, "") : text);
}

/** "YYYY-MM-DD" and a real day, unlike 2027-02-30. */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

/** Today in Austria, "YYYY-MM-DD". */
export const todayInVienna = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Vienna",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

/** "2027-01-03" → „03.01.2027“ */
export const formatDay = (day: string): string =>
  day.split("-").reverse().join(".");

export const isEmail = (text: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** „www.example.com/shop“, also with http(s); no other scheme. */
export const isWebAddress = (text: string): boolean =>
  /^(https?:\/\/)?[a-z0-9äöüß-]+(\.[a-z0-9äöüß-]+)+(:\d+)?([/?#]\S*)?$/i.test(
    text
  );

/** A web address ready for a link. */
export const webHref = (text: string): string =>
  /^https?:\/\//i.test(text) ? text : `https://${text}`;

/** 24 hex digits: the id of a document. */
export const isDocumentId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);

/** A copy without these fields, for answers to people who may not see them. */
export function omitFields<T extends object, K extends string>(
  value: T,
  fields: readonly K[]
): Omit<T, K> {
  const copy = { ...value } as Record<string, unknown>;
  for (const field of fields) delete copy[field];
  return copy as Omit<T, K>;
}
