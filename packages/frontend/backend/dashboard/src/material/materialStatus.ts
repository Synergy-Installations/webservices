/**
 * Where the material of an Anfrage stands: from „Offen“ to „Verbaut“ — pure.
 * One word per line, so that it changes with one tap. „Liegt bei“ is part of
 * it: Lager, Baustelle or still at the dealer.
 */
import { isObject, readText } from "../platform/inputs";
import {
  MATERIAL_LIMITS,
  MaterialLine,
  parseMaterialLine,
} from "./billOfMaterials";
import { isKeyOf } from "./groups";
import { readAmount } from "./pasteMaterial";

export const MATERIAL_STATES = {
  open: "Offen",
  ordered: "Bestellt",
  delivered: "Geliefert",
  inStore: "Im Lager",
  onSite: "Auf der Baustelle",
  atDealer: "Beim Händler",
  installed: "Verbaut",
} as const;
export type MaterialState = keyof typeof MATERIAL_STATES;

/** Here, so that the work can start. At the dealer it still has to be fetched. */
const HERE: readonly MaterialState[] = [
  "delivered",
  "inStore",
  "onSite",
  "installed",
];

/** The one step that usually comes next, for the button. */
export const NEXT_STATE: Partial<Record<MaterialState, MaterialState>> = {
  open: "ordered",
  ordered: "delivered",
  delivered: "installed",
  inStore: "onSite",
  atDealer: "onSite",
  onSite: "installed",
};

export interface MaterialStatus {
  state: MaterialState;
  /** What was really used, for the closing; null: as planned. */
  installed: number | null;
  dealer: string;
  note: string;
}

export const MATERIAL_TEXT_LIMITS = { dealer: 120, note: 500 } as const;

export const isHere = (line: Pick<MaterialStatus, "state">): boolean =>
  HERE.includes(line.state);

/** „4 von 9 da“ */
export const hereLabel = (
  lines: readonly Pick<MaterialStatus, "state">[]
): string => `${lines.filter(isHere).length} von ${lines.length} da`;

/** Where a Monteur finds it, for the papers of the site. */
export function whereItIs(
  line: Pick<MaterialStatus, "state" | "dealer">
): string {
  switch (line.state) {
    case "inStore":
      return "Lager";
    case "onSite":
    case "installed":
      return "Baustelle";
    case "atDealer":
      return line.dealer ? `abzuholen bei ${line.dealer}` : "beim Händler";
    case "delivered":
      return "geliefert, Ort noch offen";
    case "ordered":
      return "wird geliefert";
    default:
      return "noch nicht bestellt";
  }
}

/** The quantity that counts for the closing: null as long as nothing is in. */
export const installedQuantity = (
  line: Pick<MaterialLine, "quantity"> &
    Pick<MaterialStatus, "state" | "installed">
): number | null =>
  line.state === "installed" ? (line.installed ?? line.quantity) : null;

/** The line of the material list with its state. */
export function parseListedMaterial(
  body: unknown,
  today?: string
): { value: MaterialLine & MaterialStatus } | { error: string } {
  const input = isObject(body) ? body : {};
  const line = parseMaterialLine(
    { ...input, quantity: readAmount(input.quantity) },
    today
  );
  if ("error" in line) return line;
  const status = parseMaterialStatus(input);
  if ("error" in status) return status;
  return {
    value: {
      ...line.value,
      state: "open",
      installed: null,
      dealer: "",
      note: "",
      ...status.value,
    },
  };
}

/** Only the parts of the state that were sent. */
export function parseMaterialStatus(
  body: unknown
): { value: Partial<MaterialStatus> } | { error: string } {
  const input = isObject(body) ? body : {};
  const value: Partial<MaterialStatus> = {};
  if ("state" in input) {
    if (!isKeyOf(MATERIAL_STATES, input.state)) {
      return { error: "Bitte einen Stand wählen." };
    }
    value.state = input.state;
  }
  if ("installed" in input) {
    const isEmpty = input.installed === null || input.installed === "";
    const installed = isEmpty ? null : readAmount(input.installed);
    if (
      !isEmpty &&
      (installed === null ||
        installed < 0 ||
        installed > MATERIAL_LIMITS.quantity)
    ) {
      return { error: "Bitte eintragen, wie viel verbaut wurde." };
    }
    value.installed = installed;
  }
  for (const field of ["dealer", "note"] as const) {
    if (!(field in input)) continue;
    const text = readText(input[field]);
    if (text.length > MATERIAL_TEXT_LIMITS[field]) {
      return {
        error: `Bitte höchstens ${MATERIAL_TEXT_LIMITS[field]} Zeichen.`,
      };
    }
    value[field] = text;
  }
  return { value };
}

/** Lines of an offer that are not in the list yet, so nothing comes twice. */
export const newOfferLines = <T extends Pick<MaterialLine, "name" | "source">>(
  existing: readonly Pick<MaterialLine, "name" | "source">[],
  offered: readonly T[]
): T[] =>
  offered.filter(
    (line) =>
      !existing.some(
        (other) => other.name === line.name && other.source === line.source
      )
  );
