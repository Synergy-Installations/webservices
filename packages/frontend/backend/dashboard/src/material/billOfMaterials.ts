/**
 * The material of one Anfrage (Stückliste) — checks, pure. The model is
 * db/models/billOfMaterials.ts, one per Anfrage. It holds quantities, never
 * prices: Monteure may see it.
 */
import {
  isDocumentId,
  isObject,
  readNumber,
  readText,
} from "../platform/inputs";
import { parseProvenance, Provenance } from "../platform/provenance";
import { isServiceKey } from "../services/definition";
import { isKeyOf, Unit, UNITS } from "./groups";

/** `source` says where the line comes from: „Angebot 2027-004“, „von Hand“. */
export interface MaterialLine extends Provenance {
  /** Article it stands for; null for free text. */
  articleId: string | null;
  /** Kept with the line, so that it stays readable if the article changes. */
  name: string;
  quantity: number;
  unit: Unit;
  /** The „Leistung“ it is for; missing or "": for the whole project. */
  service?: string;
}

export const MATERIAL_LIMITS = {
  lines: 300,
  name: 240,
  quantity: 1_000_000,
} as const;

/** Digits after the comma a quantity keeps. */
const QUANTITY_DIGITS = 3;

export function parseMaterialLine(
  body: unknown,
  today?: string
): { value: MaterialLine } | { error: string } {
  const input = isObject(body) ? body : {};
  const name = readText(input.name);
  if (!name) return { error: "Bitte eintragen, was gebraucht wird." };
  if (name.length > MATERIAL_LIMITS.name) {
    return { error: `Bitte höchstens ${MATERIAL_LIMITS.name} Zeichen.` };
  }
  const articleId = input.articleId || null;
  if (articleId !== null && !isDocumentId(articleId)) {
    return { error: "Diesen Artikel gibt es nicht." };
  }
  const typed = readNumber(input.quantity);
  const quantity =
    typed === null ? null : Number(typed.toFixed(QUANTITY_DIGITS));
  if (
    quantity === null ||
    quantity <= 0 ||
    quantity > MATERIAL_LIMITS.quantity
  ) {
    return { error: "Bitte eine Menge über 0 eintragen." };
  }
  if (!isKeyOf(UNITS, input.unit)) {
    return { error: "Bitte eine Einheit wählen." };
  }
  const provenance = parseProvenance(input, today);
  if ("error" in provenance) return provenance;
  return {
    value: {
      articleId: articleId as string | null,
      name,
      quantity,
      unit: input.unit,
      ...("service" in input
        ? { service: isServiceKey(input.service) ? input.service : "" }
        : {}),
      ...provenance.value,
    },
  };
}

/** All lines, or what is wrong in which line (counted from 1). */
export function parseMaterialLines(
  body: unknown,
  today?: string
): { value: MaterialLine[] } | { error: string } {
  if (!Array.isArray(body)) return { error: "Bitte Zeilen eintragen." };
  if (body.length > MATERIAL_LIMITS.lines) {
    return {
      error: `Es sind höchstens ${MATERIAL_LIMITS.lines} Zeilen möglich.`,
    };
  }
  const lines: MaterialLine[] = [];
  for (let index = 0; index < body.length; index++) {
    const line = parseMaterialLine(body[index], today);
    if ("error" in line) {
      return { error: `Zeile ${index + 1}: ${line.error}` };
    }
    lines.push(line.value);
  }
  return { value: lines };
}
