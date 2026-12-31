/**
 * Packs one piece of the data of a company as a ZIP: some records with their
 * tables, or some files. A piece is small enough for one request, and says
 * where the next one goes on. Server only, in the frame of the company.
 */
import { strToU8, zipSync, type Zippable } from "fflate";
import type { ExportPart, ExportPosition } from "../db/models/dataExport";
import { findCompanyDetails } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { readText } from "../platform/inputs";
import { fetchStoredFile } from "../storage/storedFiles";
import { zipNames } from "../storage/zip";
import {
  type AreaFile,
  DATA_AREAS,
  type DataArea,
  type TakenAlong,
  valuesAt,
} from "./dataAreas";
import { explanation, pieceName, tableOf, withoutFields } from "./dataExport";
import { namesFor, peopleNames, ProjectNames } from "./dataPeople";
import { findLogo } from "./lookStore";

type Doc = Record<string, unknown>;
type ExportedArea = DataArea & { export: TakenAlong };

const EXPORTED = DATA_AREAS.filter(
  (area): area is ExportedArea => !("not" in area.export)
);
const WITH_FILES = EXPORTED.filter((area) => area.export.files);

/** Records read at once. */
const BATCH = 200;
/** A piece is closed after so many bytes, before they are packed. */
const RECORD_BYTES = 12 * 1024 * 1024;
const FILE_BYTES = 40 * 1024 * 1024;
/** Bigger files are not packed but offered as they are. */
export const SINGLE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 400;
const FILE_TIMEOUT_MS = 20_000;

export const START: ExportPosition = {
  stage: "records",
  area: "",
  after: null,
  files: 0,
};

export interface Piece {
  /** Null: there was nothing more to pack here. */
  zip: Uint8Array | null;
  count: number;
  /** Big files, offered on their own. */
  singles: Omit<ExportPart, "id">[];
  missing: string[];
  /** Records whose files were looked at. */
  looked: number;
  /** Null: everything is packed. */
  next: ExportPosition | null;
}

/** Where the areas of a stage go on. */
const from = <A extends DataArea>(areas: readonly A[], name: string): A[] =>
  areas.slice(
    Math.max(
      0,
      areas.findIndex((area) => area.name === name)
    )
  );

const readBatch = (
  area: ExportedArea,
  after: ExportPosition["after"],
  limit: number
): Promise<Doc[]> => {
  const [model] = area.models;
  const { bytes } = area.export;
  return model
    .find(after ? { _id: { $gt: after } } : {}, bytes ? `+${bytes.path}` : "")
    .sort({ _id: 1 })
    .limit(limit)
    .lean<Doc[]>();
};

const lastId = (docs: readonly Doc[]) =>
  docs[docs.length - 1]?._id as ExportPosition["after"];

/** Ids of the projects a record is about. */
const projectOf = (area: DataArea, record: Doc): unknown =>
  area.name === "Projekte"
    ? record._id
    : (record.submitId ?? record.inquiryId ?? null);

// --- Records --------------------------------------------------------------

export async function packRecords(
  position: ExportPosition,
  options: { number: number; days: number; until: number; now: Date }
): Promise<Piece> {
  const files: Zippable = {};
  const taken = new Set<string>();
  const [people, projects] = [await peopleNames(), new ProjectNames()];
  const names = namesFor(people, projects);
  let bytes = 0;
  let count = 0;
  const isStart = !position.area;
  if (isStart) Object.assign(files, await firstFiles(options));

  /** Writes what was read of an area as a table and in full. */
  const write = (
    { name, export: how }: ExportedArea,
    records: Doc[],
    isContinued: boolean
  ) => {
    const file = pieceName(name, isContinued ? options.number : 1);
    const plain = records.map((record) =>
      withoutFields(record, how.without ?? [])
    );
    const text = JSON.stringify(plain);
    files[`Tabellen/${file}.csv`] = strToU8(
      tableOf(how.columns, records, names, valuesAt)
    );
    files[`Vollständig/${file}.json`] = strToU8(
      `${JSON.stringify(
        {
          Bereich: name,
          Personen: mentioned(text, people),
          Projekte: projects.known(
            records.map((record) => projectOf({ name } as DataArea, record))
          ),
          Einträge: plain,
        },
        null,
        1
      )}\n`
    );
    bytes += text.length;
    count += records.length;
  };

  const done = (next: ExportPosition | null): Piece => ({
    zip: Object.keys(files).length ? zipSync(files, { level: 6 }) : null,
    count,
    singles: [],
    missing: [],
    looked: 0,
    next,
  });

  for (const area of from(EXPORTED, position.area)) {
    const isContinued = area.name === position.area && !!position.after;
    let after = isContinued ? position.after : null;
    const records: Doc[] = [];
    let size = 0;
    for (;;) {
      const batch = area.export.records
        ? await area.export.records()
        : await readBatch(area, after, BATCH);
      for (const record of batch) {
        size += JSON.stringify(withoutFields(record, [])).length;
        if (area.name === "Projekte") projects.add(record);
        const { bytes: own } = area.export;
        const [content] = own ? valuesAt(record, own.path) : [];
        if (own && content) {
          const buffer = toBytes(content);
          const [path] = zipNames(
            [
              {
                folder: area.name,
                name: readText(valuesAt(record, own.name)[0]) || "Datei",
              },
            ],
            taken
          );
          files[path] = buffer;
          bytes += buffer.length;
        }
      }
      if (area.name !== "Projekte") {
        await projects.learn(
          batch.flatMap((record) => projectOf(area, record) ?? [])
        );
      }
      records.push(...batch);
      if (area.export.records || batch.length < BATCH) break;
      after = lastId(batch);
      if (bytes + size > RECORD_BYTES || Date.now() > options.until) {
        write(area, records, isContinued);
        return done({ stage: "records", area: area.name, after, files: 0 });
      }
    }
    if (records.length) write(area, records, isContinued);
    const following = EXPORTED[EXPORTED.indexOf(area) + 1];
    if (!following) break;
    if (bytes > RECORD_BYTES || Date.now() > options.until) {
      return done({
        stage: "records",
        area: following.name,
        after: null,
        files: 0,
      });
    }
  }
  return done({ stage: "files", area: "", after: null, files: 0 });
}

/** What it is, the company itself and its logo. */
async function firstFiles(options: {
  days: number;
  now: Date;
}): Promise<Zippable> {
  const company = await findCompanyDetails(currentCompanyId());
  const logo = company?.look.logo
    ? await findLogo(company.id, company.look.logo)
    : null;
  return {
    "Bitte zuerst lesen.txt": strToU8(
      `\ufeff${explanation({
        company: company?.name ?? "Ihrer Firma",
        at: options.now,
        areas: ["Firma", ...EXPORTED.map(({ name }) => name)],
        left: DATA_AREAS.flatMap(({ name, export: taken }) =>
          "not" in taken ? [{ name, why: taken.not }] : []
        ),
        days: options.days,
      })}`
    ),
    "Vollständig/Firma.json": strToU8(
      `${JSON.stringify(
        {
          Name: company?.name ?? "",
          "Adresse im Internet": company?.slug ?? "",
          "Eigene Adressen": (company?.domains ?? []).map(({ host }) => host),
          Farben: {
            color: company?.look.color ?? "",
            accentColor: company?.look.accentColor ?? "",
          },
          "Angelegt am": company?.createdAt ?? "",
        },
        null,
        1
      )}\n`
    ),
    ...(logo && company
      ? { [`Firma/${company.look.logo}`]: new Uint8Array(logo.bytes) }
      : {}),
  };
}

/** Those of the known people whose id is in the text. */
function mentioned(
  text: string,
  people: ReadonlyMap<string, string>
): Record<string, string> {
  const ids = new Set(
    Array.from(text.matchAll(/"([a-f0-9]{24})"/g), ([, id]) => id)
  );
  return Object.fromEntries(
    Array.from(ids).flatMap((id) => {
      const name = people.get(id);
      return name ? [[id, name]] : [];
    })
  );
}

/** The database gives bytes back as `Binary`. */
const toBytes = (value: unknown): Uint8Array =>
  Buffer.isBuffer(value)
    ? new Uint8Array(value)
    : new Uint8Array((value as { value: () => Uint8Array }).value());

// --- Files ----------------------------------------------------------------

class NotThere extends Error {}

type Fetched = { bytes: Uint8Array } | { tooBig: number };

/** The bytes of a file, or how big it is if that is too much. */
async function fetchFile(filePath: string): Promise<Fetched> {
  let response: Response;
  try {
    response = await fetchStoredFile(filePath, {
      signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
    });
  } catch (error) {
    // Not a path of this company: the same as if it was not there.
    if (error instanceof Error && /^(Not a|A) file of/.test(error.message)) {
      throw new NotThere(error.message);
    }
    throw error;
  }
  if (response.status === 404 || response.status === 403) {
    await response.body?.cancel();
    throw new NotThere(String(response.status));
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Stored file could not be read (${response.status}).`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > SINGLE_BYTES) {
    await response.body?.cancel();
    return { tooBig: length };
  }
  return { bytes: new Uint8Array(await response.arrayBuffer()) };
}

/**
 * Some files, each in the folder of its project. `giveUp`: a file that
 * cannot be read now counts as missing, after several tries.
 */
export async function packFiles(
  position: ExportPosition,
  options: { until: number; giveUp: boolean }
): Promise<Piece> {
  const files: Zippable = {};
  const taken = new Set<string>();
  const packed = new Set<string>();
  const projects = new ProjectNames();
  const singles: Piece["singles"] = [];
  const missing: string[] = [];
  let bytes = 0;
  let looked = 0;
  let count = 0;

  const done = (next: ExportPosition | null): Piece => ({
    // Photos and PDFs are packed already.
    zip: count ? zipSync(files, { level: 0 }) : null,
    count,
    singles,
    missing,
    looked,
    next,
  });

  const add = async (file: AreaFile, project: string) => {
    if (packed.has(file.filePath)) return;
    packed.add(file.filePath);
    const [path] = zipNames(
      [{ folder: [project, file.folder], name: file.name }],
      taken
    );
    try {
      const found = await fetchFile(file.filePath);
      if ("tooBig" in found) {
        singles.push({
          name: `${project} – ${file.name}`.slice(0, 200),
          kind: "single",
          count: 1,
          size: found.tooBig,
          filePath: file.filePath,
        });
        return;
      }
      files[path] = found.bytes;
      bytes += found.bytes.length;
      count++;
    } catch (error) {
      if (!(error instanceof NotThere)) {
        if (!options.giveUp) throw error;
        console.error("EXPORT_FILE_NOT_READ", error);
      }
      missing.push(path.slice(0, 300));
    }
  };
  // Never before something was done, or it would never go on.
  const isFull = () =>
    packed.size > 0 &&
    (bytes > FILE_BYTES || count >= MAX_FILES || Date.now() > options.until);

  for (const area of from(WITH_FILES, position.area)) {
    const isContinued = area.name === position.area;
    let after = isContinued ? position.after : null;
    let skip = isContinued ? position.files : 0;
    for (;;) {
      const batch = await readBatch(area, after, BATCH);
      const holding = batch
        .map((record) => ({ record, files: area.export.files!(record) }))
        .filter((entry) => entry.files.length);
      await projects.learn(
        holding.flatMap(({ record }) => projectOf(area, record) ?? [])
      );
      for (const { record, files: found } of holding) {
        const id = String(projectOf(area, record) ?? "");
        const title = projects.get(id);
        // Two projects can have the same title.
        const folder = title ? `${title} ${id.slice(-4)}` : "Ohne Projekt";
        for (let index = skip; index < found.length; index++) {
          if (isFull()) {
            return done({
              stage: "files",
              area: area.name,
              after,
              files: index,
            });
          }
          await add(found[index], folder);
        }
        skip = 0;
        after = record._id as ExportPosition["after"];
      }
      looked += batch.length;
      if (batch.length < BATCH) break;
      after = lastId(batch);
      if (isFull()) {
        return done({ stage: "files", area: area.name, after, files: 0 });
      }
    }
  }
  return done(null);
}

/** So many records may have files, for „ungefähr 40 %“. */
export async function recordsWithFiles(): Promise<number> {
  const counts = await Promise.all(
    WITH_FILES.map(({ models: [model] }) => model.countDocuments({}))
  );
  return counts.reduce((sum, count) => sum + count, 0);
}
