/**
 * Reads what people write into lists: Austrian numbers, amounts and days.
 * Nothing is guessed: what is not clear becomes null. Pure.
 */
import { readBankAmount, readBankDay } from "../closing/bankStatement";
import { isDayKey } from "../platform/inputs";
import { foldText } from "../platform/searchText";

const MONTHS = [
  /^(jan|jan(n)?er|januar)$/,
  /^(feb|feber|februar)$/,
  /^(mar|marz|mrz|march)$/,
  /^(apr|april)$/,
  /^(mai|may)$/,
  /^(jun|juni|june)$/,
  /^(jul|juli|july)$/,
  /^(aug|august)$/,
  /^(sep|sept|september)$/,
  /^(okt|oct|oktober|october)$/,
  /^(nov|november)$/,
  /^(dez|dec|dezember|december)$/,
];

/**
 * "2027-02-03" out of „03.02.2027“, „3.2.27“, „2027-02-03“, „3. Februar
 * 2027“, „Mi, 03.02.2027 08:00“. Day before month, as it is written here.
 */
export function readDay(text: string): string | null {
  const value = text
    .trim()
    .replace(/^(mo|di|mi|do|fr|sa|so)[a-z]*[.,]*\s+/i, "")
    .replace(/(\d)\.\s+(?=\d)/g, "$1.");
  const plain = readBankDay(value);
  if (plain) return plain;
  const named = /^(\d{1,2})\.?\s*([a-zäöü]+)\.?\s*(\d{4}|\d{2})$/i.exec(value);
  if (!named) return null;
  const month = MONTHS.findIndex((word) => word.test(foldText(named[2])));
  const key = `${named[3].length === 2 ? `20${named[3]}` : named[3]}-${String(month + 1).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  return month >= 0 && isDayKey(key) ? key : null;
}

/** „1.234,56 €“, „1,234.56“, „EUR 50,-“ in cents. */
export const readMoney = (text: string): number | null =>
  readBankAmount(text.replace(/^(EUR|€)\s*/i, "").replace(/,\s*[-–]+$/, ""));

/** „20“, „20 %“, „20,0“ */
export function readPercent(text: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?\s*%?$/.exec(text.trim());
  return match ? Number(`${match[1]}.${match[2] ?? 0}`) : null;
}

export const readYes = (text: string): boolean | null => {
  const word = foldText(text.trim());
  if (/^(ja|j|x|yes|y|1|wahr|true|ok|erledigt|fertig|done)$/.test(word)) {
    return true;
  }
  return /^(nein|n|no|0|falsch|false|offen|)$/.test(word) ? false : null;
};

/** The same word however it is written: „In  Arbeit“ and „in arbeit“. */
export const wordKey = (text: string): string =>
  foldText(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
