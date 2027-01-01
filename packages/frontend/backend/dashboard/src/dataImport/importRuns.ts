/**
 * Imports as the page works with them: begin, look at, change, take over,
 * take back, throw away. The work itself is in importWork.ts. Server only,
 * in the frame of the company; the routes check the rights.
 */
import { Types } from "mongoose";
import { personLabel } from "../auth/invitations";
import { requireRoom } from "../billing/limits";
import { csvText } from "../closing/invoiceExport";
import ImportEntry, {
  type ImportEntryInterface,
} from "../db/models/importEntry";
import ImportPiece, {
  type ImportPieceInterface,
} from "../db/models/importPiece";
import ImportRun, { type ImportRunInterface } from "../db/models/importRun";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { GOODS_GROUPS, isKeyOf, OFFER_GROUPS, UNITS } from "../material/groups";
import { currentCompanyId } from "../platform/companyContext";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import {
  isDayKey,
  isDocumentId,
  isObject,
  readText,
  todayInVienna,
} from "../platform/inputs";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
} from "../storage/bunny";
import { askForRemoval } from "../storage/fileRemoval";
import { issueUploadToken } from "../storage/uploadToken";
import { makeIdFor } from "./ids";
import { allowedTargets, loadKnown } from "./known";
import { IMPORT_LIMITS } from "./limits";
import { mapColumns, parseMapping } from "./mapping";
import {
  countRows,
  countTargets,
  obstaclesOf,
  type PieceRow,
  type PlanInput,
  planImport,
  previewOf,
} from "./plan";
import {
  DUPLICATE_RULES,
  type ImportListEntry,
  type ImportPreview,
  type ImportRunView,
  type ImportTable,
  isBefore,
  isWorking,
  NEW_PROJECT,
  PREVIEW_PAGE,
  ROW_CHOICES,
  ROW_STATES,
  type TableOptions,
  type UndoPreview,
  type WordAnswers,
} from "./run";
import { type FieldKey, isField, isTarget, TARGET_KEYS } from "./targets";
import { previewUndo } from "./undoImport";

/** With a sentence for the page. */
export class ImportError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
    this.name = "ImportError";
  }
}
const GONE = () =>
  new ImportError("Diesen Import gibt es nicht mehr. Bitte neu laden.", 404);
const BUSY = () =>
  new ImportError("Daran wird gerade gearbeitet. Bitte kurz warten.", 409);

const DAY_MS = 24 * 60 * 60 * 1000;
/** Files that never arrived do not stay longer. */
const UPLOAD_DAYS = 1;
const LISTED = 50;

type Run = ImportRunInterface;

export async function findRun(id: string): Promise<Run> {
  await dbConnect();
  const run = isDocumentId(id)
    ? await ImportRun.findById(id).lean<Run>()
    : null;
  if (!run) throw GONE();
  return run;
}

// --- Begin -------------------------------------------------------------------

export interface ImportUpload {
  uploadUrl: string;
  path: string;
  token: string;
  contentType: string;
  expiresAt: number;
}

/** Names the files of a new import, and how the browser brings them. */
export async function startRun(
  body: unknown,
  createdBy: string
): Promise<{ id: string; uploads: ImportUpload[] }> {
  const sent = isObject(body) && Array.isArray(body.files) ? body.files : [];
  const files = sent.filter(isObject).map((file) => ({
    name: readText(file.name).slice(0, 200),
    bytes: Number(file.size),
    contentType: normalizeUploadContentType(readText(file.type)),
  }));
  if (!files.length || files.some(({ name }) => !name)) {
    throw new ImportError("Bitte eine Datei wählen.");
  }
  if (files.length > IMPORT_LIMITS.files) {
    throw new ImportError(
      `Es gehen höchstens ${IMPORT_LIMITS.files} Dateien auf einmal.`
    );
  }
  for (const { name, bytes } of files) {
    if (!Number.isInteger(bytes) || bytes < 1) {
      throw new ImportError(`„${name}“ ist leer.`);
    }
    if (bytes > IMPORT_LIMITS.fileBytes) {
      throw new ImportError(`„${name}“ ist zu groß. Möglich sind 25 MB.`);
    }
  }
  const all = files.reduce((sum, { bytes }) => sum + bytes, 0);
  if (all > IMPORT_LIMITS.allBytes) {
    throw new ImportError("Zusammen sind die Dateien zu groß.");
  }
  const noRoom = await requireRoom("storage", all);
  if (noRoom) throw new ImportError(noRoom.message, 403);
  const secret = process.env.UPLOAD_TOKEN_SECRET;
  if (!secret) {
    throw new ImportError("Hochladen ist noch nicht eingerichtet.", 503);
  }

  await dbConnect();
  const _id = new Types.ObjectId();
  const exp = Math.floor(Date.now() / 1000) + 30 * 60;
  const uploads = await Promise.all(
    files.map(async ({ name, bytes, contentType }): Promise<ImportUpload> => {
      const path = buildUserUploadPath({
        companyId: currentCompanyId(),
        area: "dashboard",
        scopeKey: String(_id),
        filename: name,
      });
      return {
        uploadUrl: uploadEndpoint(),
        path,
        contentType,
        expiresAt: exp,
        token: await issueUploadToken(
          { path, contentType, maxBytes: bytes, exp },
          secret
        ),
      };
    })
  );
  await ImportRun.create({
    _id,
    createdBy,
    files: files.map(({ name, bytes }, index) => ({
      name,
      bytes,
      filePath: `/${uploads[index].path}`,
    })),
    keptUntil: new Date(Date.now() + UPLOAD_DAYS * DAY_MS),
  });
  return { id: String(_id), uploads };
}

/** All files are there: from here on it is opened in the background. */
export async function filesArrived(id: string): Promise<void> {
  const { keepDays } = await featureConfig("dataImport");
  const { matchedCount } = await ImportRun.updateOne(
    { _id: id, state: "uploading" },
    {
      $set: {
        state: "opening",
        keptUntil: new Date(Date.now() + keepDays * DAY_MS),
      },
    }
  );
  if (!matchedCount) throw GONE();
}

// --- Look at -----------------------------------------------------------------

async function namesOf(ids: readonly unknown[]): Promise<Map<string, string>> {
  const users = await User.find(
    { _id: { $in: ids } },
    "firstName lastName emailAddress"
  ).lean<({ _id: unknown } & Parameters<typeof personLabel>[0])[]>();
  return new Map(users.map((user) => [String(user._id), personLabel(user)]));
}

const iso = (at: Date | null | undefined): string | null =>
  at ? new Date(at).toISOString() : null;

export async function viewRun(run: Run): Promise<ImportRunView> {
  const names = await namesOf([run.createdBy]);
  return {
    _id: String(run._id),
    state: run.state,
    createdAt: iso(run.createdAt)!,
    createdBy: names.get(String(run.createdBy)) ?? "",
    files: run.files.map(({ name, bytes }) => ({ name, bytes })),
    tables: run.tables,
    readings: run.readings,
    problems: run.problems,
    progress: run.progress,
    rows: run.rows,
    counts: run.counts ?? {},
    failed: run.failed,
    appliedAt: iso(run.appliedAt),
    undoneAt: iso(run.undoneAt),
    kept: run.kept,
    keptUntil: run.isTidied ? null : iso(run.keptUntil),
    problem: run.problem,
  };
}

export async function listRuns(): Promise<ImportListEntry[]> {
  await dbConnect();
  const runs = await ImportRun.find(
    { state: { $ne: "uploading" } },
    "-tables.samples -readings"
  )
    .sort({ createdAt: -1 })
    .limit(LISTED)
    .lean<Run[]>();
  const names = await namesOf(runs.map(({ createdBy }) => createdBy));
  return runs.map((run) => ({
    _id: String(run._id),
    state: run.state,
    createdAt: iso(run.createdAt)!,
    createdBy: names.get(String(run.createdBy)) ?? "",
    names: run.files.map(({ name }) => name),
    targets: TARGET_KEYS.filter((target) =>
      run.tables.some((table) => table.isOn && table.targets.includes(target))
    ),
    rows: run.rows,
    counts: run.counts ?? {},
    failed: run.failed,
    keptUntil: run.isTidied ? null : iso(run.keptUntil),
  }));
}

/** All rows of an import, list by list. Only of those that are switched on. */
export async function loadTables(
  run: Pick<Run, "_id" | "tables">
): Promise<PlanInput["tables"]> {
  const on = run.tables.filter(({ isOn }) => isOn);
  const pieces = await ImportPiece.find(
    { runId: run._id, table: { $in: on.map(({ id }) => id) } },
    "table index rows"
  )
    .sort({ table: 1, index: 1 })
    .lean<Pick<ImportPieceInterface, "table" | "index" | "rows">[]>();
  const rows = new Map<string, PieceRow[]>(on.map(({ id }) => [id, []]));
  for (const piece of pieces) {
    const list = rows.get(piece.table);
    for (const row of piece.rows) list?.push(row);
  }
  return on.map((table) => ({ table, rows: rows.get(table.id) ?? [] }));
}

export async function planInputOf(
  run: Pick<Run, "_id" | "tables">
): Promise<PlanInput> {
  const tables = await loadTables(run);
  return {
    tables,
    known: await loadKnown(tables),
    makeId: makeIdFor(String(run._id)),
  };
}

export async function previewRun(
  run: Run,
  query: { table?: string; state?: string; page?: number }
): Promise<ImportPreview> {
  if (!isBefore(run.state)) throw BUSY();
  const page = Math.max(0, Math.floor(query.page ?? 0) || 0);
  return previewOf(await planInputOf(run), {
    table: query.table || undefined,
    state: isKeyOf(ROW_STATES, query.state) ? query.state : undefined,
    offset: page * PREVIEW_PAGE,
    limit: PREVIEW_PAGE,
  });
}

// --- Change ------------------------------------------------------------------

/** Only as long as nothing is taken over and nobody works on it. */
const OPEN = { state: "draft" } as const;

const readWords = (value: unknown, before: WordAnswers): WordAnswers => {
  const words: WordAnswers = { ...before };
  if (!isObject(value)) return words;
  for (const [field, answers] of Object.entries(value)) {
    if (!isField(field) || !isObject(answers)) continue;
    const own = { ...words[field] };
    for (const [word, answer] of Object.entries(answers)) {
      if (/^[a-z0-9 ]{1,200}$/.test(word) && typeof answer === "string") {
        own[word] = answer.slice(0, 200);
      }
    }
    words[field as FieldKey] = own;
  }
  return words;
};

function readOptions(value: unknown, before: TableOptions): TableOptions {
  const sent = isObject(value) ? value : {};
  const id = (key: "partnerId" | "teamId") =>
    sent[key] === undefined
      ? before[key]
      : isDocumentId(sent[key])
        ? (sent[key] as string)
        : null;
  return {
    duplicates: isKeyOf(DUPLICATE_RULES, sent.duplicates)
      ? sent.duplicates
      : before.duplicates,
    tag:
      sent.tag === undefined
        ? before.tag
        : readText(sent.tag).replace(/\s+/g, " ").slice(0, 40),
    partnerId: id("partnerId"),
    goodsGroup: isKeyOf(GOODS_GROUPS, sent.goodsGroup)
      ? sent.goodsGroup
      : before.goodsGroup,
    group: isKeyOf(OFFER_GROUPS, sent.group) ? sent.group : before.group,
    unit: isKeyOf(UNITS, sent.unit) ? sent.unit : before.unit,
    priceDay:
      isDayKey(sent.priceDay) && sent.priceDay <= todayInVienna()
        ? sent.priceDay
        : before.priceDay,
    teamId: id("teamId"),
  };
}

export const standardOptions = (): TableOptions => ({
  duplicates: "suggest",
  tag: "",
  partnerId: null,
  goodsGroup: "electrical",
  group: "material",
  unit: "piece",
  priceDay: todayInVienna(),
  teamId: null,
});

/** What the person chose for one list. */
export async function changeTable(
  run: Run,
  tableId: string,
  body: unknown
): Promise<void> {
  const index = run.tables.findIndex(({ id }) => id === tableId);
  const table = run.tables[index];
  if (!table || !isObject(body)) throw GONE();
  const next: ImportTable = {
    ...table,
    options: readOptions(body.options, table.options),
    words: readWords(body.words, table.words ?? {}),
    isOn: typeof body.isOn === "boolean" ? body.isOn : table.isOn,
  };
  if (body.targets !== undefined) {
    const allowed = await allowedTargets();
    if (body.mapping === undefined) {
      // Only the kind of list was changed: the columns are looked at again.
      const sent = Array.isArray(body.targets)
        ? body.targets.filter(isTarget)
        : [];
      const guessed = mapColumns(
        table,
        allowed.filter((target) => sent.includes(target))
      );
      Object.assign(next, guessed);
    } else {
      const read = parseMapping(body, table.columns.length, allowed);
      if ("error" in read) throw new ImportError(read.error);
      next.targets = read.targets;
      next.mapping = read.mapping;
      next.by = read.mapping.map((field, at) =>
        field === table.mapping[at] ? table.by[at] : field && "person"
      );
    }
  }
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, ...OPEN, revision: run.revision },
    { $set: { [`tables.${index}`]: next }, $inc: { revision: 1 } }
  );
  if (!matchedCount) throw BUSY();
}

/** A corrected cell, or what is to happen with a row. */
export async function changeRow(
  run: Run,
  tableId: string,
  n: number,
  body: unknown
): Promise<void> {
  const table = run.tables.find(({ id }) => id === tableId);
  if (!table || !isObject(body) || !Number.isInteger(n)) throw GONE();
  const set: Record<string, unknown> = {};
  const unset: Record<string, unknown> = {};
  if (body.choice !== undefined) {
    if (isKeyOf(ROW_CHOICES, body.choice)) set["rows.$.choice"] = body.choice;
    else unset["rows.$.choice"] = "";
  }
  if (body.project !== undefined) {
    if (body.project === NEW_PROJECT || isDocumentId(body.project)) {
      set["rows.$.project"] = body.project;
    } else unset["rows.$.project"] = "";
  }
  if (body.cells !== undefined) {
    if (!isObject(body.cells)) throw GONE();
    for (const [column, text] of Object.entries(body.cells)) {
      const index = Number(column);
      if (
        !/^\d{1,3}$/.test(column) ||
        index >= table.columns.length ||
        typeof text !== "string"
      ) {
        throw GONE();
      }
      set[`rows.$.cells.${index}`] = text.trim().slice(0, IMPORT_LIMITS.cell);
      set["rows.$.isFixed"] = true;
    }
  }
  const isOpen = await ImportRun.updateOne(
    { _id: run._id, ...OPEN },
    { $inc: { revision: 1 } }
  );
  if (!isOpen.matchedCount) throw BUSY();
  if (!Object.keys(set).length && !Object.keys(unset).length) return;
  const { matchedCount } = await ImportPiece.updateOne(
    { runId: run._id, table: tableId, "rows.n": n },
    {
      ...(Object.keys(set).length ? { $set: set } : {}),
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    }
  );
  if (!matchedCount) throw GONE();
}

// --- Claude reads ------------------------------------------------------------

/** From here on the chosen files are read in the background. */
export async function askForReading(run: Run, body: unknown): Promise<void> {
  if (!(await isFeatureOn("dataImportReading"))) {
    throw new ImportError(
      "Das Lesen von PDF und Fotos ist ausgeschaltet.",
      403
    );
  }
  const noRoom = await requireRoom("assistant");
  if (noRoom) throw new ImportError(noRoom.message, 403);
  const chosen = isObject(body) && isObject(body.readings) ? body.readings : {};
  const allowed = await allowedTargets();
  const readings = run.readings.map((reading) => {
    const sent = chosen[reading.id];
    const targets = Array.isArray(sent)
      ? allowed.filter((target) => sent.includes(target))
      : [];
    return targets.length && reading.state !== "done"
      ? { ...reading, targets, state: "asked" as const, problem: null }
      : reading;
  });
  const asked = readings.filter(({ state }) => state === "asked");
  if (!asked.length) {
    throw new ImportError("Bitte wählen, was in der Datei steht.");
  }
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, ...OPEN, revision: run.revision },
    {
      $set: {
        readings,
        state: "reading",
        problem: null,
        tries: 0,
        progress: { done: 0, total: asked.length },
      },
      $inc: { revision: 1 },
    }
  );
  if (!matchedCount) throw BUSY();
}

// --- Take over and take back ---------------------------------------------------

/** What the page showed when „Übernehmen“ was clicked. */
export async function applyRun(run: Run): Promise<void> {
  const input = await planInputOf(run);
  const [obstacle] = obstaclesOf(run.tables);
  if (obstacle) throw new ImportError(obstacle);
  const planned = planImport(input);
  const counts = countTargets(planned);
  if (!Object.keys(counts).length) {
    throw new ImportError("Es gibt nichts Neues zu übernehmen.");
  }
  const projects = counts.project?.created ?? 0;
  const noRoom = projects ? await requireRoom("projects", projects) : null;
  if (noRoom) throw new ImportError(noRoom.message, 403);
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, ...OPEN, revision: run.revision },
    {
      $set: {
        state: "applying",
        isPlanned: false,
        problem: null,
        tries: 0,
        counts,
        rows: countRows(planned),
        progress: { done: 0, total: 0 },
      },
      $inc: { revision: 1 },
    }
  );
  if (!matchedCount) throw BUSY();
}

/** It stopped in the middle: on from there. */
export async function resumeRun(run: Run): Promise<void> {
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, state: "stopped" },
    { $set: { state: "applying", problem: null, tries: 0, appliedAt: null } }
  );
  if (!matchedCount) throw BUSY();
}

const mayUndo = (run: Run): boolean =>
  ["done", "stopped"].includes(run.state) && !run.isTidied;

export async function previewUndoOf(run: Run): Promise<UndoPreview> {
  if (!mayUndo(run)) throw BUSY();
  return previewUndo(run);
}

export async function undoRun(
  run: Run,
  { withChanged, by }: { withChanged: boolean; by: string }
): Promise<void> {
  if (run.isTidied) {
    throw new ImportError(
      "Dafür ist es zu spät. Die Daten dazu sind gelöscht."
    );
  }
  const total = await ImportEntry.countDocuments({
    runId: run._id,
    state: { $in: ["open", "done"] },
  });
  const { matchedCount } = await ImportRun.updateOne(
    { _id: run._id, state: { $in: ["done", "stopped"] }, isTidied: false },
    {
      $set: {
        state: "undoing",
        undoChanged: withChanged,
        undoneBy: new Types.ObjectId(by),
        problem: null,
        tries: 0,
        progress: { done: 0, total },
      },
    }
  );
  if (!matchedCount) throw BUSY();
}

/** „Verwerfen“, before anything was taken over: nothing of it stays. */
export async function discardRun(run: Run): Promise<void> {
  const { deletedCount } = await ImportRun.deleteOne({
    _id: run._id,
    state: { $in: ["uploading", "draft", "opening", "reading"] },
    // Somebody is writing its rows right now.
    $or: [{ busyUntil: null }, { busyUntil: { $lt: new Date() } }],
  });
  if (!deletedCount) throw BUSY();
  await ImportPiece.deleteMany({ runId: run._id });
  await askForRemoval(run.files.map(({ filePath }) => filePath));
}

// --- What did not fit ----------------------------------------------------------

/**
 * The rows with a problem as a file for Excel: the columns as they were and
 * the reason behind them. Never read as a formula.
 */
export async function problemsFile(run: Run): Promise<string> {
  const lines: string[][] = [];
  const add = (table: ImportTable, rows: string[][]) => {
    if (!rows.length) return;
    if (lines.length) lines.push([]);
    lines.push([table.name], ["Zeile", ...table.columns, "Warum"]);
    lines.push(...rows);
  };
  if (isBefore(run.state)) {
    const input = await planInputOf(run);
    const cells = new Map(
      input.tables.map(({ table, rows }) => [
        table.id,
        new Map(rows.map((row) => [row.n, row.cells])),
      ])
    );
    for (const { table, rows } of planImport(input)) {
      add(
        table,
        rows
          .filter(({ state, problems }) => state === "error" || problems.length)
          .map(({ n, problems }) => [
            String(n),
            ...table.columns.map(
              (_, index) => cells.get(table.id)?.get(n)?.[index] ?? ""
            ),
            problems.map(({ text }) => text).join(" "),
          ])
      );
    }
  } else if (!isWorking(run.state)) {
    await addFailedRows(run, add);
  }
  return `\ufeff${lines.map((line) => line.map(csvText).join(";")).join("\r\n")}\r\n`;
}

/** After taking over: what was left out then, and what failed on the way. */
async function addFailedRows(
  run: Run,
  add: (table: ImportTable, rows: string[][]) => void
): Promise<void> {
  const failed = new Map<string, string[]>();
  const entries = await ImportEntry.find(
    { runId: run._id, state: "failed" },
    "key reason"
  ).lean<Pick<ImportEntryInterface, "key" | "reason">[]>();
  for (const { key, reason } of entries) {
    const row = key.slice(0, key.lastIndexOf(":"));
    failed.set(row, [...(failed.get(row) ?? []), reason ?? ""]);
  }
  for (const table of run.tables.filter(({ isOn }) => isOn)) {
    const pieces = await ImportPiece.find({ runId: run._id, table: table.id })
      .sort({ index: 1 })
      .lean<ImportPieceInterface[]>();
    add(
      table,
      pieces.flatMap(({ rows, plan }) => {
        const cells = new Map(rows.map((row) => [row.n, row.cells]));
        return (plan ?? []).flatMap(({ n, state, problems }) => {
          const reasons = [
            ...(state === "error" ? problems.map(({ text }) => text) : []),
            ...(failed.get(`${table.id}:${n}`) ?? []),
          ];
          return reasons.length
            ? [
                [
                  String(n),
                  ...table.columns.map((_, at) => cells.get(n)?.[at] ?? ""),
                  reasons.join(" "),
                ],
              ]
            : [];
        });
      })
    );
  }
}
