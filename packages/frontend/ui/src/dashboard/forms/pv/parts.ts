import type { PvDraft } from "./optionsDraft";

/** What every part of the page gets. */
export interface PartProps {
  draft: PvDraft;
  /** Sentence for each wrong field, „modules.0.wp“. */
  errors: Record<string, string | undefined>;
  onChange: (patch: Partial<PvDraft>) => void;
}

export const PARTS = [
  { key: "general", name: "Name & Gebiet" },
  { key: "offer", name: "Module & Speicher" },
  { key: "extras", name: "Zusatzleistungen" },
  { key: "prices", name: "Preise" },
  { key: "assumptions", name: "Annahmen" },
  { key: "texts", name: "Texte" },
  { key: "try", name: "Ausprobieren" },
] as const;
export type PartKey = (typeof PARTS)[number]["key"];

const PART_OF: Record<string, PartKey> = {
  name: "general",
  countries: "general",
  regions: "general",
  modules: "offer",
  storage: "offer",
  extras: "extras",
  prices: "prices",
  assumptions: "assumptions",
  texts: "texts",
};

/** The parts with something wrong in them, in their order on the page. */
export function wrongParts(errors: PartProps["errors"]): PartKey[] {
  const wrong = new Set(
    Object.keys(errors).map((field) => PART_OF[field.split(".")[0]])
  );
  return PARTS.map(({ key }) => key).filter((key) => wrong.has(key));
}

/** The same list with one thing changed. */
export const changed = <T extends { key: string }>(
  things: readonly T[],
  key: string,
  patch: Partial<T>
): T[] =>
  things.map((thing) => (thing.key === key ? { ...thing, ...patch } : thing));

export function movedUp<T>(things: readonly T[], index: number): T[] {
  const next = [...things];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}
