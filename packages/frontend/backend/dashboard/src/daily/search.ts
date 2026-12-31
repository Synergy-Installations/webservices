/**
 * „Suche“ — pure. What can be found, how the index entries of a project look
 * and in which order hits stand. The database is in searchIndex.ts (keeps
 * the entries) and searchStore.ts (finds, and checks the rights).
 *
 * An entry holds only folded words, never titles: what is shown is read from
 * the real documents, with the rights of the person who asks.
 */
import { isObject } from "../platform/inputs";
import {
  foldText,
  queryWords,
  typoKeysOf,
  wordFilter,
  wordsOf,
} from "../platform/searchText";

export const SEARCH_KINDS = {
  project: "Anfragen",
  contact: "Kontakte",
  task: "Aufgaben",
  step: "Schritte",
  message: "Nachrichten",
  file: "Dateien",
  offer: "Angebote",
  invoice: "Rechnungen",
  setting: "Seiten und Einstellungen",
} as const;
export type SearchKind = keyof typeof SEARCH_KINDS;

/** Kinds with entries of their own; the rest is found where it is. */
export const INDEXED_KINDS = [
  "project",
  "step",
  "stepTasks",
  "chat",
  "stepChat",
  "file",
  "offer",
  "invoice",
] as const;
export type IndexedKind = (typeof INDEXED_KINDS)[number];

export interface SearchHit {
  kind: SearchKind;
  id: string;
  title: string;
  /** Which project, or a part of the message. */
  detail: string;
  path: string;
  /** ISO date; "" if there is none. */
  at: string;
}

export interface SearchAnswer {
  hits: SearchHit[];
  /** Nothing was written like that; these are similar. */
  isSimilar: boolean;
  /** Projects that are not in the index yet. */
  pending: number;
}

export const SEARCH_LIMITS = {
  /** Shortest thing to search for. */
  query: 2,
  queryLength: 100,
  /** Hits of a kind next to other kinds, and alone. */
  shown: 6,
  shownAlone: 40,
  /** Entries looked at for each kind, before the rights are checked. */
  candidates: 300,
} as const;

export interface IndexEntry {
  kind: IndexedKind;
  refId: string;
  words: string[];
  /** The project it belongs to: „Müller Montage“ finds the step. */
  around: string[];
  typoKeys: string[];
  at: Date;
}

const WORDS = { few: 60, many: 400, chat: 2_000 } as const;
export const MAX_INDEXED_MESSAGES = 1_000;

/** All „text“ values of what the editor stores for a description. */
export function plainText(value: unknown, depth = 0): string {
  if (depth > 12) return "";
  if (typeof value === "string") return depth ? "" : value;
  if (Array.isArray(value)) {
    return value.map((entry) => plainText(entry, depth + 1)).join(" ");
  }
  if (!isObject(value)) return "";
  return Object.entries(value)
    .map(([key, entry]) =>
      key === "text" && typeof entry === "string"
        ? entry
        : plainText(entry, depth + 1)
    )
    .filter(Boolean)
    .join(" ");
}

export interface ProjectContent {
  title: string;
  /** Name of the customer, phone, addresses. */
  person: readonly string[];
  /** Answers and services. */
  answers: string;
  at: Date;
  steps: {
    id: string;
    title: string;
    description: unknown;
    tasks: readonly string[];
    at: Date;
  }[];
  chats: { id: string; title: string; at: Date }[];
  /** `placeId`: the conversation or the step. */
  messages: { placeId: string; text: string; files: string[]; at: Date }[];
  files: { id: string; name: string; description: string; at: Date }[];
  offers: { id: string; texts: readonly string[]; at: Date }[];
  invoices: { id: string; texts: readonly string[]; at: Date }[];
}

/** The entries of one project. Without words there is none. */
export function entriesOf(project: ProjectContent): IndexEntry[] {
  const around = wordsOf([project.title, ...project.person], WORDS.few);
  const entry = (
    kind: IndexedKind,
    refId: string,
    at: Date,
    /** Forgives typos. */
    names: readonly (string | null | undefined)[],
    texts: readonly (string | null | undefined)[] = [],
    max: number = WORDS.many
  ): IndexEntry => ({
    kind,
    refId,
    words: wordsOf([...names, ...texts], max),
    around: kind === "project" ? [] : around,
    typoKeys: typoKeysOf(wordsOf(names, WORDS.few)),
    at,
  });
  const messagesOf = (placeId: string) =>
    project.messages
      .filter((message) => message.placeId === placeId)
      // The newest first, if there are more words than fit.
      .sort((a, b) => b.at.getTime() - a.at.getTime());
  const chat = (
    kind: "chat" | "stepChat",
    id: string,
    title: string | null,
    at: Date
  ) => {
    const messages = messagesOf(id);
    return entry(
      kind,
      id,
      messages[0]?.at ?? at,
      [title],
      messages.flatMap(({ text, files }) => [text, ...files]),
      WORDS.chat
    );
  };
  return [
    {
      ...entry(
        "project",
        "",
        project.at,
        [project.title, ...project.person],
        [project.answers]
      ),
    },
    ...project.steps.flatMap(({ id, title, description, tasks, at }) => [
      entry("step", id, at, [title], [plainText(description)]),
      // Alone: not everybody who sees a step sees its tasks.
      entry("stepTasks", id, at, [], tasks),
      // The title of the step is no hit in its messages.
      chat("stepChat", id, null, at),
    ]),
    ...project.chats.map(({ id, title, at }) => chat("chat", id, title, at)),
    ...project.files.map(({ id, name, description, at }) =>
      entry("file", id, at, [name], [description])
    ),
    ...project.offers.map(({ id, texts, at }) =>
      entry("offer", id, at, texts)
    ),
    ...project.invoices.map(({ id, texts, at }) =>
      entry("invoice", id, at, texts)
    ),
  ].filter(({ words }) => words.length);
}

/**
 * Entries in which every word stands, in themselves or in the name of their
 * project, and at least one in themselves. The latter goes by the index.
 */
export function entryFilter(
  query: string,
  forgiving: boolean
): Record<string, unknown> | null {
  const own = wordFilter(query, { forgiving });
  if (!own) return null;
  const words = queryWords(query);
  return {
    $or: own.$and,
    $and: own.$and.map((clause, index) => ({
      $or: [clause, { around: { $regex: `^${words[index]}` } }],
    })),
  };
}

/** Whole words first, then the newest. */
export function rankEntries<T extends { words: string[]; at: Date | string }>(
  query: string,
  entries: readonly T[]
): T[] {
  const wanted = queryWords(query);
  const score = ({ words }: T) =>
    wanted.filter((word) => words.includes(word)).length;
  return entries
    .map((entry) => ({ entry, score: score(entry) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.entry.at).getTime() - new Date(a.entry.at).getTime()
    )
    .map(({ entry }) => entry);
}

/** The part of a message around the first word that was searched for. */
export function snippet(query: string, text: string, length = 120): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= length) return line;
  const wanted = queryWords(query);
  const words = line.split(" ");
  let position = 0;
  let start = 0;
  for (const word of words) {
    const folded = foldText(word).replace(/^[^a-z0-9]+/, "");
    if (wanted.some((entry) => folded.startsWith(entry))) {
      start = Math.max(0, position - 40);
      break;
    }
    position += word.length + 1;
  }
  // Do not begin in the middle of a word.
  if (start) start = line.indexOf(" ", start) + 1;
  const part = line.slice(start, start + length).trimEnd();
  return `${start ? "… " : ""}${part}${start + length < line.length ? " …" : ""}`;
}
