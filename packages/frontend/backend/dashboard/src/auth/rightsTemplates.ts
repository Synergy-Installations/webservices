/**
 * Templates of the user management: they only tick the rights that usually
 * go together, every tick can be changed afterwards. Pure.
 */
import {
  ACCESS_RIGHT_LABELS,
  KNOWN_ACCESS_RIGHTS,
  KnownAccessRight,
  normalizeAccessRights,
} from "./access";

export interface RightsTemplate {
  name: string;
  rights: readonly KnownAccessRight[];
  /** What else is needed, because rights alone do not do it. */
  hint: string | null;
}

export const RIGHTS_TEMPLATES = {
  management: {
    name: "Geschäftsführung",
    rights: ["all:*"],
    hint: null,
  },
  office: {
    name: "Büro",
    rights: ["all:submits", "all:status", "submit:*", "montage:*", "offer:*"],
    hint: "Sieht alle Anfragen. Schreiben kann die Person dort, wo sie bei „Personen“ steht. Das Freigeben haken Sie extra an.",
  },
  installer: {
    name: "Monteur",
    rights: [],
    hint: "Sieht Termine und Aufträge des eigenen Teams. Das Team teilen Sie unter „Teams“ zu.",
  },
  subcontractor: {
    name: "Subfirma",
    rights: [],
    hint: "Sieht nur Projekte, zu denen Sie sie einladen: im Projekt unter „Personen“.",
  },
} as const satisfies Record<string, RightsTemplate>;

export type RightsTemplateKey = keyof typeof RIGHTS_TEMPLATES;

/**
 * The rights after choosing a template, and what changes. Rights this list
 * does not know (from the time before the user management) stay.
 */
export function applyRightsTemplate(
  current: unknown,
  key: RightsTemplateKey
): { rights: string[]; added: string[]; removed: string[] } {
  const known: readonly string[] = KNOWN_ACCESS_RIGHTS;
  const before = normalizeAccessRights(current);
  const wanted: readonly string[] = RIGHTS_TEMPLATES[key].rights;
  const rights = [
    ...before.filter((right) => !known.includes(right)),
    ...known.filter((right) => wanted.includes(right)),
  ];
  const label = (right: string) =>
    ACCESS_RIGHT_LABELS[right as KnownAccessRight] ?? right;
  return {
    rights,
    added: rights.filter((right) => !before.includes(right)).map(label),
    removed: before.filter((right) => !rights.includes(right)).map(label),
  };
}
