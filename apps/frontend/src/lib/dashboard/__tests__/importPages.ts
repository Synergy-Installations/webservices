/**
 * Imports as the server answers them, for englishPages.test.ts. Everything
 * people wrote is „Xyz“, so that a German word is always one of ours.
 */
import type { ImportsPage } from "@com.synergy/frontend-backend-dashboard/api/imports";
import {
  type ImportPreview,
  type ImportRunView,
  type ImportTable,
  NO_ROWS,
  type PreviewRow,
  ROW_STATES,
  type RowState,
  RUN_STATES,
  type RunState,
  TWIN_REASONS,
  type TwinReason,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  FIELD_KEYS,
  IMPORT_FIELDS,
  TARGET_KEYS,
} from "@com.synergy/frontend-backend-dashboard/dataImport/targets";

const COUNTS = Object.fromEntries(
  TARGET_KEYS.map((target) => [target, { created: 2, changed: 1 }])
);
/** One table for each target, with every field it has. */
const tables: ImportTable[] = TARGET_KEYS.map((target) => {
  const mapping = FIELD_KEYS.filter(
    (key) => IMPORT_FIELDS[key].target === target
  );
  return {
    id: target,
    name: "Xyz",
    columns: [...mapping.map(() => "Xyz"), "Xyz"],
    rows: 3,
    samples: mapping.map(() => ["Xyz"]),
    isOn: true,
    targets: [target],
    mapping: [...mapping, null],
    by: [...mapping.map((_, n) => (n ? "ai" : "content")), null] as never,
    options: {
      duplicates: "suggest",
      tag: "",
      partnerId: null,
      goodsGroup: "other",
      group: "material",
      unit: "piece",
      priceDay: "2030-01-01",
      teamId: null,
    } as ImportTable["options"],
    words: {},
  };
});

const run = (state: RunState, more: Partial<ImportRunView> = {}) =>
  ({
    _id: state,
    state,
    createdAt: "2030-01-01T10:00:00.000Z",
    createdBy: "Xyz",
    files: [{ name: "Xyz", bytes: 1 }],
    tables: [],
    readings: [],
    problems: [],
    progress: null,
    rows: null,
    counts: {},
    failed: 0,
    appliedAt: null,
    undoneAt: null,
    kept: 0,
    keptUntil: null,
    problem: null,
    ...more,
  }) satisfies ImportRunView;

const reading = (
  type: "application/pdf" | "image/jpeg" | "text",
  state: "waiting" | "done" | "failed"
): ImportRunView["readings"][number] => ({
  id: `${type} ${state}`,
  name: "Xyz",
  file: 0,
  entry: "",
  type,
  bytes: 1,
  pages: type === "application/pdf" ? 3 : 1,
  state,
  targets: ["contact"],
  found: 2,
  rounds: 1,
  problem:
    state === "failed" ? "Claude hat darin nichts davon gefunden." : null,
});

/** As planImport says it, one of each kind. */
const PROBLEMS = [
  "„Xyz“ ist kein Datum.",
  "„Xyz“ ist keine Telefonnummer.",
  "„Xyz“ ist hier nicht bekannt.",
  "Der Name des Projekts fehlt.",
  "Das Montageteam ist am 2.1.2030 schon verplant.",
];
const row = (state: RowState, n: number): PreviewRow => ({
  table: "contact",
  row: n + 1,
  cells: tables[0].columns.map(() => "Xyz"),
  state,
  problems:
    state === "error" ? PROBLEMS.map((text) => ({ column: 0, text })) : [],
  parts: [{ target: "contact", does: "create" }],
  twin: null,
  projects: [{ key: "p1", name: "Xyz" }],
  project: null,
  choice: null,
});

export const importPreview: ImportPreview = {
  counts: { new: 3, added: 1, same: 1, skipped: 1, error: 1 },
  targets: COUNTS,
  rows: [
    ...(Object.keys(ROW_STATES) as RowState[]).map(row),
    ...(Object.keys(TWIN_REASONS) as TwinReason[]).map((by, n) => ({
      ...row("added", 20 + n),
      twin: { name: "Xyz", by, suggestion: "add" as const },
    })),
  ],
  total: 120,
  questions: [
    {
      table: "project",
      field: "project.step",
      word: "Xyz",
      rows: 2,
      options: [{ key: "xyz", name: "Xyz" }],
    },
  ],
  openQuestions: 2,
  obstacles: [
    "„Xyz“: Bitte wählen, was das ist.",
    "„Xyz“: Für „Projekte“ fehlt die Spalte „Name des Projekts“.",
  ],
};

export const importRuns: ImportRunView[] = [
  run("uploading"),
  run("opening"),
  run("draft", {
    tables,
    readings: [
      reading("application/pdf", "waiting"),
      reading("image/jpeg", "failed"),
      reading("text", "done"),
    ],
    problems: [{ name: "Xyz", reason: "Diese Datei im ZIP bleibt zu." }],
    keptUntil: "2030-03-01T10:00:00.000Z",
  }),
  run("applying", { progress: { done: 1, total: 4 } }),
  run("stopped", {
    problem:
      "Die Übernahme ist stehen geblieben. Sie können weitermachen oder alles zurücknehmen.",
    counts: COUNTS,
    keptUntil: "2030-03-01T10:00:00.000Z",
  }),
  run("done", {
    rows: { ...NO_ROWS, new: 4, error: 1 },
    counts: COUNTS,
    failed: 2,
    appliedAt: "2030-01-01T11:00:00.000Z",
    keptUntil: "2030-03-01T10:00:00.000Z",
  }),
  run("undone", {
    counts: COUNTS,
    kept: 2,
    undoneAt: "2030-01-02T11:00:00.000Z",
  }),
];

export const importsPage: ImportsPage = {
  targets: TARGET_KEYS,
  hasReading: true,
  runs: (Object.keys(RUN_STATES) as RunState[]).map((state) => ({
    ...run(state),
    names: ["Xyz"],
    targets: TARGET_KEYS,
  })),
};
