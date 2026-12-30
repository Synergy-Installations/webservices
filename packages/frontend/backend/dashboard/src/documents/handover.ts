/**
 * Abschlussmappe: which files of the Anfrage the customer gets at the end —
 * pure. The files stay where they are; the folder only points to them.
 *
 * - The office puts it together and releases it; before that the customer
 *   does not see it.
 * - Nobody sees or adds a file here that they may not read in the Anfrage.
 *   Only the release makes a file readable for the customer.
 */
import { isObject } from "../platform/inputs";
import type { Release } from "../platform/release";
import type { ProjectFile } from "./projectFiles";

export const HANDOVER_GROUPS = {
  datasheets: "Datenblätter",
  plans: "Pläne",
  inspection: "Prüfbefund",
  completion: "Fertigmeldung",
  photos: "Fotos",
  other: "Sonstiges",
} as const;
export type HandoverGroup = keyof typeof HANDOVER_GROUPS;
export const HANDOVER_GROUP_KEYS = Object.keys(
  HANDOVER_GROUPS
) as HandoverGroup[];

/** Belong into every folder; „Sonstiges“ may stay empty. */
const EXPECTED: readonly HandoverGroup[] = [
  "datasheets",
  "plans",
  "inspection",
  "completion",
  "photos",
];

export const HANDOVER_LIMIT = 200;

export interface HandoverItem {
  group: HandoverGroup;
  filePath: string;
}

export interface HandoverFolder {
  items: HandoverItem[];
  revision: number;
  release: Release;
}

const isGroup = (value: unknown): value is HandoverGroup =>
  typeof value === "string" &&
  (HANDOVER_GROUP_KEYS as string[]).includes(value);

const PATTERNS: readonly [HandoverGroup, RegExp][] = [
  ["inspection", /pr(ü|u|ue)f|befund|protokoll|messung/i],
  ["completion", /fertig|inbetrieb|abnahme/i],
  ["datasheets", /datenbl|datasheet|data[ _-]?sheet|handbuch|manual/i],
  ["plans", /plan|schema|skizze|string|belegung/i],
];

/** A first guess by the name; the office can change it. */
export function guessGroup(file: Pick<ProjectFile, "name" | "isImage">) {
  const name = file.name.normalize("NFC");
  const match = PATTERNS.find(([, pattern]) => pattern.test(name));
  return match ? match[0] : file.isImage ? "photos" : "other";
}

/**
 * The new content: [{ filePath, group }]. Files that `readable` does not
 * have are dropped. What is in the folder already and this user may not
 * read stays, because they cannot decide about it.
 */
export function parseHandoverItems(
  input: unknown,
  readable: readonly ProjectFile[],
  before: readonly HandoverItem[],
  all: readonly ProjectFile[]
): { value: HandoverItem[] } | { error: string } {
  const items: HandoverItem[] = [];
  for (const entry of Array.isArray(input) ? input : []) {
    if (!isObject(entry) || !isGroup(entry.group)) continue;
    const file = readable.find((other) => other.filePath === entry.filePath);
    if (!file || items.some((item) => item.filePath === file.filePath)) {
      continue;
    }
    items.push({ group: entry.group, filePath: file.filePath });
  }
  const kept = hiddenItems(before, readable, all);
  const value = [...items, ...kept];
  return value.length > HANDOVER_LIMIT
    ? { error: `Bitte höchstens ${HANDOVER_LIMIT} Dateien auswählen.` }
    : { value };
}

const has = (files: readonly ProjectFile[], { filePath }: HandoverItem) =>
  files.some((file) => file.filePath === filePath);

/** In the folder and still there, but not readable for this user. */
export const hiddenItems = (
  items: readonly HandoverItem[],
  readable: readonly ProjectFile[],
  all: readonly ProjectFile[]
): HandoverItem[] =>
  items.filter((item) => has(all, item) && !has(readable, item));

export interface HandoverGroupView {
  key: HandoverGroup;
  label: string;
  files: Pick<ProjectFile, "name" | "filePath" | "size" | "type">[];
  /** Nothing in it, although it belongs into every folder. */
  isMissing: boolean;
}

/**
 * The folder group by group, out of the files that still exist. `files` are
 * those this user may see: for the office what they may read, for the
 * customer of a released folder all of them.
 */
export const handoverGroups = (
  items: readonly HandoverItem[],
  files: readonly ProjectFile[]
): HandoverGroupView[] =>
  HANDOVER_GROUP_KEYS.map((key) => {
    const own = items
      .filter((item) => item.group === key)
      .flatMap((item) => {
        const file = files.find((other) => other.filePath === item.filePath);
        return file
          ? [
              {
                name: file.name,
                filePath: file.filePath,
                size: file.size,
                type: file.type,
              },
            ]
          : [];
      });
    return {
      key,
      label: HANDOVER_GROUPS[key],
      files: own,
      isMissing: !own.length && EXPECTED.includes(key),
    };
  });

/** Why the folder cannot be released yet, or null. */
export function releaseProblem(
  items: readonly HandoverItem[],
  readable: readonly ProjectFile[],
  all: readonly ProjectFile[]
): string | null {
  if (!items.some((item) => has(all, item))) {
    return "Bitte zuerst Dateien auswählen.";
  }
  return hiddenItems(items, readable, all).length
    ? "In der Mappe sind Dateien, die Sie nicht sehen dürfen. Freigeben kann sie nur, wer alle davon sieht."
    : null;
}
