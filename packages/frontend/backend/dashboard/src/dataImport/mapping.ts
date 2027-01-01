/**
 * Which column becomes what. First what the company chose for the same list
 * before, then the headings, then what stands in the cells. What is left is
 * asked: Claude (askMapping.ts) or the person. Pure.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import { foldText } from "../platform/searchText";
import { isPhoneNumber } from "../submits/manualSubmit";
import {
  type FieldKey,
  type FieldKind,
  fieldsFor,
  IMPORT_FIELDS,
  type ImportTarget,
  isField,
  isTarget,
  MUST_HAVE,
  TARGET_KEYS,
} from "./targets";
import { readDay, readMoney, wordKey } from "./values";

/** For each column its field; null: stays away. */
export type Mapping = (FieldKey | null)[];

/** Who said so; the page shows what Claude or the memory chose. */
export type MappedBy = "memory" | "heading" | "content" | "claude" | "person";

export interface GuessedMapping {
  targets: ImportTarget[];
  mapping: Mapping;
  by: (MappedBy | null)[];
}

const KIND_CHECKS: Partial<Record<FieldKind, (text: string) => boolean>> = {
  email: (text) =>
    text.split(/[;,\s]+/).some((part) => !!normalizeEmailAddress(part)),
  phone: (text) =>
    isPhoneNumber(text.split(/[;,]/)[0].trim()) &&
    text.replace(/\D/g, "").length >= 7 &&
    !readDay(text),
  postalCode: (text) => /^((a|d)-?)?\d{4,5}$/i.test(text.trim()),
  day: (text) => !!readDay(text),
  money: (text) => readMoney(text) !== null,
};

/** How many of the filled cells look like this; null: nothing is filled. */
function share(samples: readonly string[], kind: FieldKind): number | null {
  const check = KIND_CHECKS[kind];
  const filled = samples.filter(Boolean);
  if (!check || !filled.length) return null;
  return filled.filter(check).length / filled.length;
}

/** A heading counts less than cells that are clearly something else. */
function contradicts(key: FieldKey, samples: readonly string[]): boolean {
  const { kind } = IMPORT_FIELDS[key];
  if ((share(samples, kind) ?? 0) >= 0.3) return false;
  // A person can be named by an e-mail address.
  if (kind === "choice") return false;
  const others: FieldKind[] =
    kind === "text" ? ["email"] : ["email", "phone", "day"];
  return others.some(
    (other) => other !== kind && (share(samples, other) ?? 0) > 0.8
  );
}

/** „Kundennr“, „Kd-Nr.“: a number, however it is shortened. */
const NO_NAME = /nummer|nr\.?$|\bnr\b|\bnr\.|\bid\b|seit|gruppe|typ$|art$/;

const says = (key: FieldKey, heading: string): boolean => {
  const { words } = IMPORT_FIELDS[key];
  if (!words) return false;
  const small = heading.toLowerCase().trim();
  if (key === "contact.name" && NO_NAME.test(small)) return false;
  return words.test(small) || words.test(foldText(heading.trim()));
};

/** Columns by their headings, each field and each column once. */
function byHeadings(
  columns: readonly string[],
  samples: readonly string[][],
  fields: readonly FieldKey[]
): Mapping {
  // Our own words first: a template, or a file this program made.
  const mapping: Mapping = columns.map(() => null);
  for (const [index, heading] of Array.from(columns.entries())) {
    const key = fields.find(
      (field) =>
        !mapping.includes(field) &&
        wordKey(IMPORT_FIELDS[field].label) === wordKey(heading)
    );
    if (key && !contradicts(key, samples[index] ?? [])) mapping[index] = key;
  }
  for (const key of fields) {
    if (mapping.includes(key)) continue;
    const index = columns.findIndex(
      (heading, at) =>
        mapping[at] === null &&
        says(key, heading) &&
        !contradicts(key, samples[at] ?? [])
    );
    if (index >= 0) mapping[index] = key;
  }
  return mapping;
}

/** Only for what has a form of its own; a text could be anything. */
function byContent(
  mapping: Mapping,
  columns: readonly string[],
  samples: readonly string[][],
  fields: readonly FieldKey[]
): number[] {
  const found: number[] = [];
  const kinds: FieldKind[] = ["email", "phone", "postalCode", "day"];
  for (const kind of kinds) {
    const free = fields.filter(
      (key) => IMPORT_FIELDS[key].kind === kind && !mapping.includes(key)
    );
    // Two days to choose from: nobody knows which one it is.
    if (!free.length || (kind === "day" && free.length > 1)) continue;
    const index = mapping.findIndex(
      (taken, at) =>
        taken === null &&
        // „Kundennr 1001“ only looks like one.
        !(
          kind === "postalCode" &&
          NO_NAME.test(columns[at].toLowerCase().trim())
        ) &&
        (share(samples[at] ?? [], kind) ?? 0) > 0.8
    );
    if (index < 0) continue;
    mapping[index] = free.includes("contact.phone") ? "contact.phone" : free[0];
    found.push(index);
  }
  return found;
}

const NAME_WORDS: [ImportTarget, RegExp][] = [
  ["invoice", /rechnung|offene posten|\bop\b|debitor/],
  ["article", /artikel|preis|material|sortiment/],
  ["booking", /termin|kalender|montageplan/],
  ["task", /aufgabe|to ?do/],
  ["project", /projekt|auftrag|anfrage|baustelle|vorhaben/],
  ["contact", /kunde|kontakt|adress|partner/],
];

export const isComplete = (
  target: ImportTarget,
  mapping: Mapping,
  /** Said for the whole list instead of in a column. */
  given: readonly FieldKey[] = []
): boolean =>
  MUST_HAVE[target].every((oneOf) =>
    oneOf.some((key) => mapping.includes(key) || given.includes(key))
  );

/** What the list is about, by its columns and what the file is called. */
function guessTargets(
  columns: readonly string[],
  samples: readonly string[][],
  name: string,
  allowed: readonly ImportTarget[]
): ImportTarget[] {
  const named = NAME_WORDS.filter(([, words]) =>
    words.test(foldText(name).replace(/[_-]+/g, " "))
  ).map(([target]) => target);
  const fits = (target: ImportTarget) =>
    allowed.includes(target) &&
    isComplete(target, byHeadings(columns, samples, fieldsFor([target])));
  const own = (target: ImportTarget) =>
    byHeadings(columns, samples, fieldsFor([target])).filter(
      (key) => key && IMPORT_FIELDS[key].target === target
    ).length;

  if (fits("invoice")) {
    return (["contact", "project", "invoice"] as const).filter((target) =>
      allowed.includes(target)
    );
  }
  // A list of customers can have a price somewhere, a price list no customer.
  if (fits("article") && (named.includes("article") || !fits("contact"))) {
    return ["article"];
  }
  const found: ImportTarget[] = [];
  if (fits("booking")) found.push("booking");
  if (fits("task")) found.push("task");
  const isProject =
    allowed.includes("project") &&
    (own("project") > (found.length ? 1 : 0) ||
      (!found.length && named.includes("project")));
  if (isProject && fits("project")) found.unshift("project");
  if (fits("contact") && (!found.length || isProject)) found.unshift("contact");
  if (found.length) return found;
  return named.filter((target) => allowed.includes(target)).slice(0, 1);
}

/** What the company chose for a list with these headings. */
export interface RememberedMapping {
  /** `wordKey` of the heading → its field. */
  headings: Record<string, FieldKey>;
  targets: ImportTarget[];
}

/** The newest that is completely in this list; null: none. */
function remembered(
  columns: readonly string[],
  memory: readonly RememberedMapping[]
): GuessedMapping | null {
  const keys = columns.map(wordKey);
  for (const { headings, targets } of memory) {
    const names = Object.keys(headings);
    if (names.length < 2 || !names.every((name) => keys.includes(name))) {
      continue;
    }
    const mapping = keys.map((key) => headings[key] ?? null);
    return {
      targets: [...targets],
      mapping,
      by: mapping.map((key) => key && "memory"),
    };
  }
  return null;
}

export function guessMapping(
  {
    columns,
    samples,
    name,
  }: {
    columns: readonly string[];
    /** Some filled cells of each column. */
    samples: readonly string[][];
    /** Of the file and the sheet. */
    name: string;
  },
  allowed: readonly ImportTarget[],
  memory: readonly RememberedMapping[] = []
): GuessedMapping {
  const known = remembered(columns, memory);
  if (known?.targets.every((target) => allowed.includes(target))) return known;
  const targets = guessTargets(columns, samples, name, allowed);
  return mapColumns({ columns, samples }, targets);
}

/** The headings read again, for other targets than before. */
export function mapColumns(
  {
    columns,
    samples,
  }: { columns: readonly string[]; samples: readonly string[][] },
  targets: readonly ImportTarget[]
): GuessedMapping {
  const fields = fieldsFor(targets);
  const mapping = byHeadings(columns, samples, fields);
  const by: GuessedMapping["by"] = mapping.map((key) => key && "heading");
  for (const index of byContent(mapping, columns, samples, fields)) {
    by[index] = "content";
  }
  return { targets: [...targets], mapping, by };
}

/** What the page sent, or a sentence. */
export function parseMapping(
  value: unknown,
  columns: number,
  allowed: readonly ImportTarget[]
): { targets: ImportTarget[]; mapping: Mapping } | { error: string } {
  const input = (value ?? {}) as { targets?: unknown; mapping?: unknown };
  const sent = Array.isArray(input.targets)
    ? input.targets.filter(isTarget)
    : [];
  const targets = TARGET_KEYS.filter((target) => sent.includes(target));
  if (targets.some((target) => !allowed.includes(target))) {
    return { error: "Das lässt sich hier nicht einlesen." };
  }
  if (!Array.isArray(input.mapping) || input.mapping.length !== columns) {
    return { error: "Bitte die Spalten noch einmal wählen." };
  }
  const fields = fieldsFor(targets);
  const mapping = input.mapping.map((key) =>
    isField(key) && fields.includes(key) ? key : null
  );
  const chosen = mapping.filter((key): key is FieldKey => !!key);
  const twice = chosen.find((key, index) => chosen.indexOf(key) !== index);
  if (twice) {
    return {
      error: `„${IMPORT_FIELDS[twice].label}“ ist zweimal gewählt.`,
    };
  }
  return { targets, mapping };
}

/** To remember it: only what was chosen, under the words of the headings. */
export function toRemember(
  columns: readonly string[],
  mapping: Mapping
): Record<string, FieldKey> {
  const headings: Record<string, FieldKey> = {};
  columns.forEach((heading, index) => {
    const key = wordKey(heading);
    const field = mapping[index];
    // „Spalte C“ is no heading; a dot or dollar no name for the database.
    if (field && key && !/^spalte [a-z]{1,2}$/.test(key)) headings[key] = field;
  });
  return headings;
}
