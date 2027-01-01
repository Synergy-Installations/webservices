/** An import as the page and the server know it. Pure. */
import type { GoodsGroup, OfferGroup, Unit } from "../material/groups";
import type { ScanType } from "./files";
import type { MappedBy, Mapping } from "./mapping";
import type { FieldKey, ImportTarget } from "./targets";

export const RUN_STATES = {
  uploading: "Dateien fehlen noch",
  opening: "Wird geöffnet",
  draft: "Zum Ansehen bereit",
  reading: "Claude liest gerade",
  applying: "Wird übernommen",
  /** In the middle, after several tries: on from there, or back. */
  stopped: "Stehen geblieben",
  done: "Übernommen",
  undoing: "Wird zurückgenommen",
  undone: "Zurückgenommen",
} as const;
export type RunState = keyof typeof RUN_STATES;

/** Something works on it, without anybody clicking. */
export const WORKING_STATES = [
  "opening",
  "reading",
  "applying",
  "undoing",
] as const satisfies readonly RunState[];
export const isWorking = (state: RunState): boolean =>
  (WORKING_STATES as readonly RunState[]).includes(state);

/** Nothing of it is stored in the lists of the company yet. */
export const isBefore = (state: RunState): boolean =>
  ["uploading", "opening", "draft", "reading"].includes(state);

/** What happens with a row that is probably there already. */
export const DUPLICATE_RULES = {
  suggest: "Wie vorgeschlagen",
  add: "Fehlendes ergänzen",
  skip: "Überspringen",
  new: "Neu anlegen",
} as const;
export type DuplicateRule = keyof typeof DUPLICATE_RULES;

export const ROW_CHOICES = {
  add: "Fehlendes ergänzen",
  skip: "Überspringen",
  new: "Neu anlegen",
  off: "Zeile weglassen",
} as const;
export type RowChoice = keyof typeof ROW_CHOICES;

/** What the list does not say itself. */
export interface TableOptions {
  duplicates: DuplicateRule;
  /** Put on every new contact: „Messe 2026“. */
  tag: string;
  /** Dealer of all articles; null: without one. */
  partnerId: string | null;
  goodsGroup: GoodsGroup;
  group: OfferGroup;
  unit: Unit;
  /** Since when the prices count, "YYYY-MM-DD". */
  priceDay: string;
  /** Team of all appointments without one in the list. */
  teamId: string | null;
}

/** For one field: the word of the list → what it means; "" = leave it. */
export type WordAnswers = Partial<Record<FieldKey, Record<string, string>>>;

export interface ImportTable {
  id: string;
  name: string;
  columns: string[];
  rows: number;
  /** Some filled cells of each column. */
  samples: string[][];
  isOn: boolean;
  targets: ImportTarget[];
  mapping: Mapping;
  by: (MappedBy | null)[];
  options: TableOptions;
  words: WordAnswers;
  /** Read by Claude out of a PDF, a photo or a text. */
  isRead?: boolean;
}

/** A file Claude would have to look at. */
export interface ImportReading {
  id: string;
  name: string;
  /** Position in `files`, and the file in it if that is a ZIP. */
  file: number;
  entry: string;
  type: ScanType | "text";
  bytes: number;
  pages: number;
  state: "waiting" | "asked" | "done" | "failed";
  /** What to look for, chosen before it starts. */
  targets: ImportTarget[];
  /** Entries found so far. */
  found: number;
  /** How often Claude was asked. */
  rounds: number;
  problem: string | null;
}

export interface ImportFile {
  name: string;
  filePath: string;
  bytes: number;
  isOpened: boolean;
}

export const ROW_STATES = {
  new: "Neu",
  added: "Ergänzt",
  same: "Schon da",
  skipped: "Übersprungen",
  error: "Mit Fehler",
} as const;
export type RowState = keyof typeof ROW_STATES;
export type RowCounts = Record<RowState, number>;
export const NO_ROWS: RowCounts = {
  new: 0,
  added: 0,
  same: 0,
  skipped: 0,
  error: 0,
};

/** How many of each are made and changed. */
export type TargetCounts = Partial<
  Record<ImportTarget, { created: number; changed: number }>
>;

/** What the page gets. */
export interface ImportRunView {
  _id: string;
  state: RunState;
  createdAt: string;
  createdBy: string;
  files: { name: string; bytes: number }[];
  tables: ImportTable[];
  readings: ImportReading[];
  problems: { name: string; reason: string }[];
  /** Of what is going on right now. */
  progress: { done: number; total: number } | null;
  rows: RowCounts | null;
  counts: TargetCounts;
  /** Rows that were not taken over although they should have been. */
  failed: number;
  appliedAt: string | null;
  undoneAt: string | null;
  /** What stayed when it was taken back. */
  kept: number;
  /** From then on only the numbers are left; null: that is so already. */
  keptUntil: string | null;
  /** Why it stopped. */
  problem: string | null;
}

export type ImportListEntry = Pick<
  ImportRunView,
  | "_id"
  | "state"
  | "createdAt"
  | "createdBy"
  | "rows"
  | "counts"
  | "keptUntil"
  | "failed"
> & { names: string[]; targets: ImportTarget[] };

export interface RowProblem {
  /** Position of the column; null: it is about the whole row. */
  column: number | null;
  text: string;
}

/** A row in the preview. */
export interface PreviewRow {
  table: string;
  /** In the file, from 1. */
  row: number;
  cells: string[];
  /** „Seite 2“: where Claude read it. */
  place?: string;
  /** Changed here in the preview. */
  isFixed?: boolean;
  state: RowState;
  problems: RowProblem[];
  /** What it becomes: „Kunde neu“, „Projekt neu“. */
  parts: { target: ImportTarget; does: PartAction }[];
  /** Somebody who is probably the same. */
  twin: RowTwin | null;
  choice: RowChoice | null;
  /** The projects of the customer, if the list does not say which one. */
  projects: { key: string; name: string }[];
  /** The one that was chosen, or NEW_PROJECT. */
  project: string | null;
}
/** Chosen instead of a project that is there. */
export const NEW_PROJECT = "new";
export type PartAction = "create" | "change" | "use";

export interface RowTwin {
  name: string;
  /** What is the same. */
  by: TwinReason;
  suggestion: Exclude<RowChoice, "off">;
}
export const TWIN_REASONS = {
  email: "Gleiche E-Mail-Adresse",
  phone: "Gleicher Name und gleiche Telefonnummer",
  name: "Gleicher Name",
} as const;
export type TwinReason = keyof typeof TWIN_REASONS;

/** A word of the list nobody can translate by rule. */
export interface ImportQuestion {
  table: string;
  field: FieldKey;
  word: string;
  /** In how many rows it stands. */
  rows: number;
  options: { key: string; name: string }[];
}

export interface ImportPreview {
  counts: RowCounts;
  targets: TargetCounts;
  rows: PreviewRow[];
  /** How many rows fit to the filter. */
  total: number;
  /** At most three at once. */
  questions: ImportQuestion[];
  openQuestions: number;
  /** Why it cannot be taken over as it is. */
  obstacles: string[];
}
export const PREVIEW_PAGE = 50;
export const QUESTIONS_AT_ONCE = 3;

/** What taking it back would do. */
export interface UndoPreview {
  removes: TargetCounts;
  /** Changed by somebody since; stays unless asked for. */
  changed: { target: ImportTarget; name: string }[];
  changedCount: number;
  /** In use by now; stays in any case. */
  used: { target: ImportTarget; name: string; reason: string }[];
  usedCount: number;
}
