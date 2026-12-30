/** „Geräte“ as the office keeps them — pure, for the routes and the forms. */
import { isObject, readText } from "../platform/inputs";

export interface EquipmentEntry {
  _id: string;
  name: string;
  color: string;
  active: boolean;
  /** Days that were asked about and are taken by another appointment. */
  takenOn: string[];
}

export interface EquipmentInput {
  name: string;
  color: string;
  active: boolean;
}

export const MAX_EQUIPMENT_NAME = 60;
export const MAX_EQUIPMENT_PER_BOOKING = 10;
export const EQUIPMENT_COLOR = "#7C3AED";
/** To choose from, so that nobody has to type them. */
export const EQUIPMENT_EXAMPLES = [
  "Gerüst",
  "Leiterlift",
  "Kran",
  "Anhänger",
] as const;

/** The checked fields that were sent; a new entry needs a name. */
export function parseEquipment(
  body: unknown,
  { isNew }: { isNew: boolean }
): { value: Partial<EquipmentInput> } | { error: string } {
  const input = isObject(body) ? body : {};
  const value: Partial<EquipmentInput> = {};
  if (isNew || "name" in input) {
    const name = readText(input.name).replace(/\s+/g, " ");
    if (!name) return { error: "Bitte einen Namen eintragen." };
    if (name.length > MAX_EQUIPMENT_NAME) {
      return {
        error: `Der Name darf höchstens ${MAX_EQUIPMENT_NAME} Zeichen haben.`,
      };
    }
    value.name = name;
  }
  if (isNew || "color" in input) {
    const color = readText(input.color) || EQUIPMENT_COLOR;
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      return { error: "Bitte eine Farbe auswählen." };
    }
    value.color = color;
  }
  if ("active" in input) {
    if (typeof input.active !== "boolean") {
      return { error: "Bitte ein- oder ausschalten." };
    }
    value.active = input.active;
  }
  return { value };
}

/** Ids from a request, each once; undefined if none were sent. */
export function parseEquipmentIds(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const ids = Array.isArray(value) ? value : [];
  if (
    !Array.isArray(value) ||
    ids.length > MAX_EQUIPMENT_PER_BOOKING ||
    !ids.every((id) => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id))
  ) {
    throw new Error("INVALID_EQUIPMENT");
  }
  return Array.from(new Set(ids as string[]));
}
