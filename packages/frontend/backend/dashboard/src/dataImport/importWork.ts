/**
 * The work of an import, piece by piece: opening the files, letting Claude
 * read, taking over, taking back, and throwing away what is over. Server only.
 *
 * Whoever has time works: the task at Trigger.dev (trigger/dataImport.ts),
 * the page while it is open, and the hourly run for what is left. Each takes
 * an import for itself for a while, and every step can run again without
 * doing anything twice.
 */
import { Types } from "mongoose";
import { ADMIN_RIGHTS } from "../auth/access";
import { personLabel } from "../auth/invitations";
import { ClaudeError } from "../ai/askClaude";
import { requireRoom } from "../billing/limits";
import ImportEntry from "../db/models/importEntry";
import ImportMemory, {
  type ImportMemoryInterface,
} from "../db/models/importMemory";
import ImportPiece, {
  type ImportPieceInterface,
} from "../db/models/importPiece";
import ImportRun, { type ImportRunInterface } from "../db/models/importRun";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { recordChanges } from "../platform/auditStore";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { membersWithRights } from "../platform/companyMembers";
import { isFeatureOn } from "../platform/featureStore";
import { duringImport } from "../platform/viaImport";
import { loadServices } from "../services/serviceStore";
import { askForRemoval } from "../storage/fileRemoval";
import { readStoredFile } from "../storage/storedFiles";
import { officeMembers } from "../submits/officeMembers";
import { type ApplyContext, applyRows, type ImportActor } from "./applyRows";
import { askForMapping, MAX_SAMPLES } from "./askMapping";
import { countsText } from "./countsText";
import { findEntry, readFileContent, textOfWord } from "./files";
import { planInputOf, standardOptions } from "./importRuns";
import { allowedTargets } from "./known";
import { IMPORT_LIMITS } from "./limits";
import { guessMapping, type RememberedMapping, toRemember } from "./mapping";
import {
  countRows,
  countTargets,
  type PieceRow,
  type PlannedRow,
  planImport,
} from "./plan";
import { columnsOfReading, readNext } from "./readFile";
import { MAX_ROUNDS } from "./readingCost";
import {
  type ImportReading,
  type ImportTable,
  isBefore,
  type RunState,
  type TargetCounts,
  WORKING_STATES,
} from "./run";
import { TARGET_KEYS } from "./targets";
import { isExampleRow } from "./templates";
import { undoNext } from "./undoImport";
import { readWordFile } from "./wordFile";

type Run = ImportRunInterface;

/** Longer than a step takes, so that nobody else starts with the same. */
const LEASE_MS = 3 * 60 * 1000;
/** After so many tries it stops and says so. */
const GIVE_UP = 5;
/** Each costs money. */
const READING_TRIES = 2;
/** Less than that is not worth beginning a step. */
const STEP_MS = 8_000;
const PIECE_ROWS = 200;
/** A document of the database holds 16 MB. */
const PIECE_CHARS = 2_000_000;

// --- Stored rows ---------------------------------------------------------------

function inPieces<T extends { cells: string[] }>(rows: readonly T[]): T[][] {
  const pieces: T[][] = [];
  let size = 0;
  for (const row of rows) {
    const length = row.cells.reduce((sum, cell) => sum + cell.length, 0);
    const last = pieces.at(-1);
    if (last && last.length < PIECE_ROWS && size + length < PIECE_CHARS) {
      last.push(row);
      size += length;
    } else {
      pieces.push([row]);
      size = length;
    }
  }
  return pieces;
}

async function storeRows(
  runId: Types.ObjectId,
  table: string,
  rows: readonly PieceRow[]
): Promise<void> {
  // From a try before: it may have ended in the middle.
  await ImportPiece.deleteMany({ runId, table });
  const pieces = inPieces(rows);
  for (let at = 0; at < pieces.length; at += 20) {
    await ImportPiece.insertMany(
      pieces.slice(at, at + 20).map((piece, index) => ({
        runId,
        table,
        index: at + index,
        rows: piece,
      }))
    );
  }
}

/** Some cells of each column that hold something, spread over the list. */
function samplesOf(
  columns: number,
  rows: readonly { cells: string[] }[]
): string[][] {
  return Array.from({ length: columns }, (_, column) => {
    const samples: string[] = [];
    for (const { cells } of rows) {
      const cell = cells[column];
      if (cell && !samples.includes(cell)) samples.push(cell.slice(0, 120));
      if (samples.length >= MAX_SAMPLES) break;
    }
    return samples;
  });
}

// --- Opening -------------------------------------------------------------------

async function memories(): Promise<(RememberedMapping & { words: any })[]> {
  const docs = await ImportMemory.find({})
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean<ImportMemoryInterface[]>();
  return docs.map(({ headings, targets, words }) => ({
    headings,
    targets,
    words,
  }));
}

async function makeTable(
  input: {
    id: string;
    name: string;
    columns: string[];
    rows: readonly PieceRow[];
  },
  allowed: Awaited<ReturnType<typeof allowedTargets>>
): Promise<ImportTable> {
  const { id, name, columns, rows } = input;
  const samples = samplesOf(columns.length, rows);
  const memory = await memories();
  const guessed = guessMapping({ columns, samples, name }, allowed, memory);
  const known = memory.find(
    ({ headings }) =>
      guessed.by.includes("memory") &&
      JSON.stringify(headings) ===
        JSON.stringify(toRemember(columns, guessed.mapping))
  );
  const table: ImportTable = {
    id,
    name,
    columns,
    rows: rows.length,
    samples,
    isOn: guessed.targets.length > 0,
    ...guessed,
    options: standardOptions(),
    words: known?.words ?? {},
  };
  const isUnclear =
    guessed.mapping.includes(null) && !guessed.by.includes("memory");
  if (!isUnclear || !(await isFeatureOn("dataImportReading"))) return table;
  if (await requireRoom("assistant")) return table;
  try {
    const { mapping, added } = await askForMapping(table, allowed);
    table.mapping = mapping;
    for (const index of added) table.by[index] = "claude";
  } catch (error) {
    // Then the person chooses. Nothing else is missing.
    if (!(error instanceof ClaudeError)) throw error;
  }
  return table;
}

async function openNext(run: Run): Promise<void> {
  const index = run.files.findIndex(({ isOpened }) => !isOpened);
  const file = run.files[index];
  if (!file) {
    await save(run, { state: "draft", progress: null });
    return;
  }
  const { bytes } = await readStoredFile(file.filePath);
  if (bytes.byteLength > IMPORT_LIMITS.fileBytes) {
    throw new Error("The file is larger than it said");
  }
  const content = readFileContent(file.name, bytes);
  const allowed = await allowedTargets();
  const tables = run.tables.filter(({ id }) => !id.startsWith(`f${index}t`));
  const readings = run.readings.filter(({ file: of }) => of !== index);
  const problems = [...run.problems, ...content.problems].slice(0, 100);
  let rows = tables.reduce((sum, table) => sum + table.rows, 0);
  for (const [at, found] of Array.from(content.tables.entries())) {
    rows += found.rows.length;
    if (rows > IMPORT_LIMITS.rows || tables.length >= IMPORT_LIMITS.sheets) {
      problems.push({
        name: found.name,
        reason: `Auf einmal gehen höchstens ${IMPORT_LIMITS.rows} Zeilen. Diese Liste bitte in einem eigenen Import.`,
      });
      rows -= found.rows.length;
      continue;
    }
    const id = `f${index}t${at}`;
    const own = found.rows
      .filter(({ cells }) => !isExampleRow(found.columns, cells))
      .map(({ number, cells }): PieceRow => ({ n: number, cells }));
    await storeRows(run._id, id, own);
    tables.push(
      await makeTable(
        { id, name: found.name, columns: found.columns, rows: own },
        allowed
      )
    );
  }
  content.readings.slice(0, 20).forEach((found, at) => {
    readings.push({
      ...found,
      id: `f${index}r${at}`,
      file: index,
      state: "waiting",
      targets: [],
      found: 0,
      rounds: 0,
      problem: null,
    });
  });
  const isLast = run.files.every((one, at) => one.isOpened || at === index);
  await save(run, {
    tables,
    readings,
    problems,
    [`files.${index}.isOpened`]: true,
    progress: isLast ? null : { done: index + 1, total: run.files.length },
    ...(isLast ? { state: "draft" } : {}),
  });
}

// --- Claude reads --------------------------------------------------------------

async function sourceOf(
  run: Run,
  reading: ImportReading
): Promise<string | Uint8Array | null> {
  const file = run.files[reading.file];
  if (!file) return null;
  const { bytes } = await readStoredFile(file.filePath);
  const own = findEntry(file.name, bytes, reading.entry);
  if (!own || reading.type !== "text") return own;
  const word = readWordFile(own, IMPORT_LIMITS.unpacked);
  return "error" in word
    ? null
    : textOfWord(word.parts).slice(0, IMPORT_LIMITS.text);
}

async function readOn(run: Run): Promise<void> {
  const index = run.readings.findIndex(({ state }) => state === "asked");
  const reading = run.readings[index];
  if (!reading) {
    await save(run, { state: "draft", progress: null });
    return;
  }
  const at = `readings.${index}`;
  const done = run.readings.filter(
    ({ state, targets }) => targets.length && state !== "asked"
  ).length;
  const finish = async (more: Record<string, unknown>) => {
    const isLast = run.readings.every(
      (one, other) => other === index || one.state !== "asked"
    );
    await save(run, {
      ...more,
      ...(isLast
        ? { state: "draft", progress: null }
        : { progress: { done: done + 1, total: run.progress?.total ?? 0 } }),
    });
  };
  const tableId = `${reading.id}c`;
  const pieces = await ImportPiece.find({ runId: run._id, table: tableId })
    .sort({ index: 1 })
    .lean<ImportPieceInterface[]>();
  const before = pieces.flatMap(({ rows }) => rows);
  const toTable = async (rows: readonly PieceRow[]) => {
    const { fields, names } = columnsOfReading(reading.targets);
    const table: ImportTable = {
      id: tableId,
      name: reading.name,
      columns: names,
      rows: rows.length,
      samples: samplesOf(names.length, rows),
      isOn: true,
      targets: reading.targets,
      mapping: fields,
      by: fields.map(() => "claude"),
      options: standardOptions(),
      words: {},
      isRead: true,
    };
    return [...run.tables.filter(({ id }) => id !== tableId), table];
  };
  try {
    const source = await sourceOf(run, reading);
    if (!source) throw new Error("The file is gone");
    const { rows, isLast } = await readNext({ reading, source, before });
    if (rows.length) {
      await ImportPiece.create({
        runId: run._id,
        table: tableId,
        index: pieces.length,
        rows,
      });
    }
    const all = [...before, ...rows];
    const rounds = reading.rounds + 1;
    if (!isLast && rounds < MAX_ROUNDS) {
      await save(run, {
        [`${at}.found`]: all.length,
        [`${at}.rounds`]: rounds,
      });
      return;
    }
    await finish({
      [`${at}.found`]: all.length,
      [`${at}.rounds`]: rounds,
      [`${at}.state`]: all.length ? "done" : "failed",
      [`${at}.problem`]: all.length
        ? null
        : "Claude hat darin nichts davon gefunden.",
      ...(all.length ? { tables: await toTable(all) } : {}),
    });
  } catch (error) {
    // Not set up, or over the limit: trying again changes nothing.
    const isFinal =
      error instanceof ClaudeError &&
      ["not_available", "limit_reached", "no_credit"].includes(error.reason);
    if (!isFinal && run.tries < READING_TRIES) throw error;
    await finish({
      [`${at}.state`]: "failed",
      [`${at}.problem`]:
        error instanceof ClaudeError
          ? error.message
          : "Die Datei ließ sich nicht lesen.",
      ...(before.length ? { tables: await toTable(before) } : {}),
    });
  }
}

// --- Taking over ---------------------------------------------------------------

/** Stores what each row becomes, so that it stays what the page showed. */
async function storePlan(run: Run): Promise<void> {
  const planned = planImport(await planInputOf(run));
  let order = 0;
  for (const { table, rows } of planned) {
    const byRow = new Map(rows.map((row) => [row.n, row]));
    const pieces = await ImportPiece.find(
      { runId: run._id, table: table.id },
      "index rows.n"
    )
      .sort({ index: 1 })
      .lean<{ _id: Types.ObjectId; rows: { n: number }[] }[]>();
    for (const piece of pieces) {
      const plan = piece.rows.flatMap(({ n }): PlannedRow[] => {
        const row = byRow.get(n);
        return row ? [row] : [];
      });
      await ImportPiece.updateOne(
        { _id: piece._id },
        { $set: { plan, order, isDone: false } }
      );
      order += 1;
    }
  }
  await save(run, {
    isPlanned: true,
    counts: countTargets(planned),
    rows: countRows(planned),
    progress: {
      done: 0,
      total: planned.reduce((sum, { rows }) => sum + rows.length, 0),
    },
  });
}

async function actorOf(run: Run): Promise<ImportActor> {
  const user = await User.findById(
    run.createdBy,
    "firstName lastName emailAddress createdUserAuthId"
  ).lean<{ createdUserAuthId?: string } & Parameters<typeof personLabel>[0]>();
  return {
    dbUserId: String(run.createdBy),
    userAuthId: user?.createdUserAuthId ?? "",
    name: user ? personLabel(user) : "",
  };
}

async function applyNext(run: Run): Promise<void> {
  if (!run.isPlanned) return storePlan(run);
  const piece = await ImportPiece.findOne({
    runId: run._id,
    isDone: false,
    order: { $ne: null },
  })
    .sort({ order: 1 })
    .lean<ImportPieceInterface>();
  if (!piece) return finishApplying(run);
  const table = run.tables.find(({ id }) => id === piece.table);
  const plan = piece.plan ?? [];
  if (table && plan.length) {
    const projects = plan
      .flatMap(({ parts }) => parts)
      .filter(({ target, does }) => target === "project" && does === "create");
    const noRoom = projects.length
      ? await requireRoom("projects", projects.length)
      : null;
    const context: ApplyContext = {
      run,
      table,
      actor: await actorOf(run),
      companies: projects.length ? await officeMembers() : [],
      services: projects.length ? await loadServices() : [],
      hasContacts: await isFeatureOn("contacts"),
      room: {
        projects: noRoom ? 0 : projects.length,
        message: noRoom?.message ?? "",
      },
    };
    await duringImport(() =>
      applyRows(context, plan, piece.order! * PIECE_ROWS)
    );
  }
  await ImportPiece.updateOne({ _id: piece._id }, { $set: { isDone: true } });
  await save(run, { progress: further(run, plan.length) });
}

async function finishApplying(run: Run): Promise<void> {
  const failed = new Set(
    (
      await ImportEntry.distinct("key", { runId: run._id, state: "failed" })
    ).map((key) => String(key).split(":").slice(0, 2).join(":"))
  );
  const made: TargetCounts = {};
  for (const target of TARGET_KEYS) {
    const [created, changed] = await Promise.all(
      (["create", "change"] as const).map(async (does) =>
        (
          await ImportEntry.distinct("docId", {
            runId: run._id,
            target,
            does,
            state: "done",
          })
        ).map(String)
      )
    );
    // Several rows can add something to the same contact, also to a new one:
    // counted as in the preview (countTargets).
    const isNew = new Set(created);
    const old = changed.filter((id) => !isNew.has(id));
    if (created.length || old.length) {
      made[target] = { created: created.length, changed: old.length };
    }
  }
  await remember(run);
  await save(run, {
    state: "done",
    progress: null,
    // Only for choosing the columns; the rows themselves are in the pieces.
    tables: run.tables.map((table) => ({ ...table, samples: [] })),
    failed: failed.size,
    counts: made,
    appliedAt: new Date(),
  });
  await note(run, run.createdBy, "create", null, countsText(made));
}

/** The next list with these headings is read the same way. */
async function remember(run: Run): Promise<void> {
  for (const table of run.tables) {
    if (!table.isOn || table.isRead) continue;
    const headings = toRemember(table.columns, table.mapping);
    const shape = Object.keys(headings).sort().join("|").slice(0, 800);
    if (Object.keys(headings).length < 2) continue;
    await ImportMemory.updateOne(
      { shape },
      { $set: { headings, targets: table.targets, words: table.words ?? {} } },
      { upsert: true }
    );
  }
}

// --- Taking back ---------------------------------------------------------------

async function undoOn(run: Run): Promise<void> {
  const looked = await duringImport(() => undoNext(run));
  if (looked) {
    await save(run, { progress: further(run, looked) });
    return;
  }
  const kept = await ImportEntry.countDocuments({
    runId: run._id,
    state: "kept",
  });
  await save(run, {
    state: "undone",
    progress: null,
    kept,
    undoneAt: new Date(),
  });
  await note(
    run,
    run.undoneBy ?? run.createdBy,
    "delete",
    countsText(run.counts),
    kept ? `zurückgenommen, ${kept} geblieben` : "zurückgenommen"
  );
}

const further = ({ progress }: Run, more: number) => ({
  done: (progress?.done ?? 0) + more,
  total: progress?.total ?? 0,
});

const note = async (
  run: Run,
  by: Types.ObjectId,
  action: "create" | "delete",
  before: string | null,
  after: string
) => {
  const user = await User.findById(by, "createdUserAuthId").lean<{
    createdUserAuthId?: string;
  }>();
  await recordChanges(
    { dbUserId: String(by), userId: user?.createdUserAuthId ?? "" },
    { entityType: "import", entityId: String(run._id) },
    action,
    "value",
    [{ key: "Import", before, after }]
  );
};

// --- Whose turn it is ------------------------------------------------------------

/** Only as long as it is still ours. */
async function save(run: Run, set: Record<string, unknown>): Promise<void> {
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, busyUntil: run.busyUntil },
    { $set: { ...set, tries: 0 } }
  );
  if (!matchedCount) throw new Error("Somebody else went on with the import");
}

const claim = (now: Date, only?: string): Promise<Run | null> =>
  ImportRun.findOneAndUpdate(
    {
      ...(only ? { _id: only } : {}),
      state: { $in: WORKING_STATES },
      $or: [{ busyUntil: null }, { busyUntil: { $lt: now } }],
    },
    {
      $set: { busyUntil: new Date(now.getTime() + LEASE_MS) },
      $inc: { tries: 1 },
    },
    { new: true, sort: { updatedAt: 1 } }
  ).lean<Run>();

const release = (run: Run, more: Record<string, unknown> = {}) =>
  ImportRun.updateOne(
    { _id: run._id, busyUntil: run.busyUntil },
    { $set: { busyUntil: null, ...more } }
  );

const STEPS: Record<
  (typeof WORKING_STATES)[number],
  (run: Run) => Promise<void>
> = {
  opening: openNext,
  reading: readOn,
  applying: applyNext,
  undoing: undoOn,
};

/** Where it stops if it does not go on, and what the page says then. */
const AFTER_GIVING_UP: Record<
  (typeof WORKING_STATES)[number],
  { state: RunState; problem: string }
> = {
  opening: {
    state: "draft",
    problem:
      "Die Dateien ließen sich nicht öffnen. Bitte noch einmal hochladen.",
  },
  reading: {
    state: "draft",
    problem: "Claude konnte die Dateien nicht lesen.",
  },
  applying: {
    state: "stopped",
    problem:
      "Die Übernahme ist stehen geblieben. Sie können weitermachen oder alles zurücknehmen.",
  },
  undoing: {
    state: "done",
    problem:
      "Das Zurücknehmen ist stehen geblieben. Bitte noch einmal versuchen.",
  },
};

const NOT_ALLOWED =
  "Angehalten: Wer den Import gestartet hat, darf das nicht mehr.";

/** Asked again before each stretch of work: rights can go in between. */
async function mayGoOn(run: Run): Promise<boolean> {
  if (!(await isFeatureOn("dataImport"))) return false;
  const by = run.state === "undoing" ? run.undoneBy : run.createdBy;
  return (await membersWithRights(ADMIN_RIGHTS)).some(
    ({ userId }) => userId === String(by)
  );
}

/**
 * Works for about as long as this; stops at the end of a step. True if
 * something is left. Never throws: what failed is tried again.
 */
export async function workOnImports(
  budgetMs: number,
  only?: string
): Promise<boolean> {
  await dbConnect();
  const end = Date.now() + budgetMs;
  for (;;) {
    const claimed = await claim(new Date(), only);
    if (!claimed) break;
    let run: Run | null = claimed;
    if (!(await mayGoOn(run))) {
      const { state } = AFTER_GIVING_UP[run.state as keyof typeof STEPS];
      await release(run, { state, problem: NOT_ALLOWED, ...stopped(state) });
      continue;
    }
    // Steps of one import follow each other without giving it out of hand.
    while (run && Date.now() < end) {
      const { state } = run;
      const step = STEPS[state as keyof typeof STEPS];
      if (!step) break;
      try {
        await step(run);
      } catch (error) {
        console.error("IMPORT_STEP_FAILED", String(run._id), state, error);
        await afterFailure(run);
        return true;
      }
      run = await ImportRun.findOneAndUpdate(
        { _id: claimed._id, busyUntil: claimed.busyUntil },
        { $set: { busyUntil: new Date(Date.now() + LEASE_MS) } },
        { new: true }
      ).lean<Run>();
      if (run) claimed.busyUntil = run.busyUntil;
    }
    if (run) await release(run);
    if (Date.now() + STEP_MS > end) break;
  }
  return !!(await ImportRun.exists({
    ...(only ? { _id: only } : {}),
    state: { $in: WORKING_STATES },
  }));
}

const stopped = (state: RunState) =>
  state === "stopped" ? { appliedAt: new Date() } : {};

async function afterFailure(run: Run): Promise<void> {
  const { state, problem } = AFTER_GIVING_UP[run.state as keyof typeof STEPS];
  await ImportRun.updateOne(
    { _id: run._id, busyUntil: run.busyUntil },
    run.tries >= GIVE_UP
      ? {
          $set: {
            state,
            problem,
            busyUntil: null,
            tries: 0,
            ...stopped(state),
          },
        }
      : {
          $set: { busyUntil: new Date(Date.now() + run.tries * 5_000) },
        }
  );
}

// --- What is over ----------------------------------------------------------------

const overFilter = (now: Date) => ({
  isTidied: false,
  keptUntil: { $lt: now },
  state: { $nin: WORKING_STATES },
});

/** After the time the company set only the numbers are left. */
export async function tidyImports(now = new Date()): Promise<void> {
  const over = await ImportRun.find(overFilter(now)).limit(20).lean<Run[]>();
  for (const run of over) {
    await askForRemoval(run.files.map(({ filePath }) => filePath));
    await ImportPiece.deleteMany({ runId: run._id });
    await ImportEntry.deleteMany({ runId: run._id });
    if (isBefore(run.state)) {
      await ImportRun.deleteOne({ _id: run._id });
      continue;
    }
    await ImportRun.updateOne(
      { _id: run._id },
      {
        $set: {
          isTidied: true,
          files: [],
          readings: [],
          problems: [],
          tables: run.tables.map(({ id, isOn, targets, rows }) => ({
            id,
            isOn,
            targets,
            rows,
            name: "",
            columns: [],
            samples: [],
            mapping: [],
            by: [],
            options: standardOptions(),
            words: {},
          })),
        },
      }
    );
  }
}

/**
 * For the background: goes on where something is left, in every company. Only
 * looks which company that is. True if there is still something to do.
 */
export async function importEverywhere(
  budgetMs: number,
  only?: string
): Promise<boolean> {
  const end = Date.now() + budgetMs;
  const waiting = await acrossCompanies("imports", () =>
    ImportRun.distinct("tenantId", {
      $or: [{ state: { $in: WORKING_STATES } }, overFilter(new Date())],
    })
  );
  const companyIds = (waiting as string[]).filter((id) => !only || id === only);
  let isLeft = false;
  for (const companyId of companyIds) {
    const rest = end - Date.now();
    if (rest < STEP_MS) return true;
    try {
      const left = await runAsCompany(companyId, async () => {
        await tidyImports();
        return workOnImports(rest);
      });
      isLeft ||= left;
    } catch (error) {
      console.error("IMPORT_FAILED", companyId, error);
    }
  }
  return isLeft;
}
