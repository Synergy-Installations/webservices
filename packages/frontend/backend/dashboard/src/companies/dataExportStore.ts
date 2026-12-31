/**
 * „Daten mitnehmen“: asking for the packages, packing them piece by piece in
 * the background, and letting them go again. Server only; in the frame of
 * the company, except `workEverywhere`.
 *
 * Whoever has time works: the task at Trigger.dev (trigger/dataExport.ts),
 * the page of the admin while it is open, and the daily run for what is left.
 * Each takes the next piece for itself, so they never do the same twice.
 */
import { randomBytes } from "node:crypto";
import User from "../db/models/user";
import { ADMIN_RIGHTS } from "../auth/access";
import { personLabel } from "../auth/invitations";
import DataExportModel, {
  type DataExportInterface,
  type ExportPart,
} from "../db/models/dataExport";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { findCompany } from "../platform/companies";
import {
  acrossCompanies,
  currentCompanyId,
  runAsCompany,
} from "../platform/companyContext";
import { backgroundOrigin } from "../platform/companyIdentity";
import { membersWithRights } from "../platform/companyMembers";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { formatDay, isEmail, todayInVienna } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import { askForRemoval } from "../storage/fileRemoval";
import { storeSubmitFile } from "../storage/storedFiles";
import { adminAddresses, mailFromOperator } from "./adminMails";
import {
  EXPORTS_PER_DAY,
  type ExportPage,
  type ExportView,
  partText,
} from "./dataExport";
import {
  packFiles,
  packRecords,
  type Piece,
  recordsWithFiles,
  START,
} from "./dataPieces";

export const DATA_PATH = "/at-AT/dashboard/einstellungen/daten";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longer than a piece takes, so that nobody else starts with the same. */
const LEASE_MS = 2 * 60 * 1000;
/** Then the rest of the time is for storing it. */
const PIECE_MS = 30_000;
/** After so many tries a file counts as missing … */
const GIVE_UP_FILE = 3;
/** … and after so many the whole package as failed. */
const GIVE_UP = 6;

const isOver = (expiresAt: Date | null | undefined, now: Date): boolean =>
  !!expiresAt && new Date(expiresAt) <= now;

// --- For the page ---------------------------------------------------------

export async function exportPage(now = new Date()): Promise<ExportPage> {
  await dbConnect();
  const [docs, { days }] = await Promise.all([
    DataExportModel.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .lean<DataExportInterface[]>(),
    featureConfig("dataExport"),
  ]);
  const people = await User.find(
    { _id: { $in: docs.map(({ askedBy }) => askedBy) } },
    "firstName lastName emailAddress"
  ).lean<({ _id: unknown } & Parameters<typeof personLabel>[0])[]>();
  const names = new Map(
    people.map((person) => [String(person._id), personLabel(person)])
  );
  return {
    exports: docs.map((doc) =>
      toView(doc, names.get(String(doc.askedBy)) ?? "", now)
    ),
    days,
    whyNot: whyNot(docs, now),
  };
}

function toView(
  doc: DataExportInterface,
  askedBy: string,
  now: Date
): ExportView {
  const isGone = doc.state !== "working" && isOver(doc.expiresAt, now);
  return {
    id: String(doc._id),
    state: isGone && doc.state === "ready" ? "expired" : doc.state,
    askedAt: new Date(doc.createdAt).toISOString(),
    askedBy,
    doneAt: doc.doneAt && new Date(doc.doneAt).toISOString(),
    expiresAt: doc.expiresAt && new Date(doc.expiresAt).toISOString(),
    progress: progressOf(doc),
    parts:
      doc.state === "ready" && !isGone
        ? doc.parts.map(({ id, name, kind, count, size }) => ({
            id,
            name,
            what: partText(kind, count),
            size,
          }))
        : [],
    missing: doc.missing.length,
  };
}

/** The records count as a fifth: most of the time goes into the files. */
function progressOf(doc: DataExportInterface): number {
  if (doc.state !== "working") return 100;
  if (doc.position.stage === "records") return doc.parts.length ? 10 : 0;
  const share = doc.toLookAt ? Math.min(1, doc.looked / doc.toLookAt) : 0;
  return Math.round(20 + 75 * share);
}

function whyNot(
  docs: readonly Pick<DataExportInterface, "state" | "createdAt">[],
  now: Date
): string | null {
  if (docs.some(({ state }) => state === "working")) {
    return "Ihre Daten werden gerade zusammengestellt.";
  }
  const today = docs.filter(
    ({ createdAt }) => now.getTime() - new Date(createdAt).getTime() < DAY_MS
  );
  return today.length >= EXPORTS_PER_DAY
    ? "Heute haben Sie Ihre Daten schon mehrmals geholt. Morgen geht es wieder."
    : null;
}

/** The id of the new one, or why there is none. */
export async function askForExport(
  dbUserId: string
): Promise<{ id: string } | { problem: string }> {
  const { whyNot: problem } = await exportPage();
  if (problem) return { problem };
  try {
    const doc = await DataExportModel.create({
      askedBy: dbUserId,
      position: START,
    });
    return { id: String(doc._id) };
  } catch (error) {
    // Two at the same moment: there is only ever one.
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    return { problem: "Ihre Daten werden gerade zusammengestellt." };
  }
}

/** A package that can be fetched; null if there is none (any more). */
export async function findPart(
  exportId: string,
  partId: string,
  now = new Date()
): Promise<ExportPart | null> {
  await dbConnect();
  const doc = await DataExportModel.findOne({
    _id: exportId,
    state: "ready",
    expiresAt: { $gt: now },
  }).lean<DataExportInterface>();
  return doc?.parts.find(({ id }) => id === partId) ?? null;
}

// --- Working --------------------------------------------------------------

/** Takes the next piece; null if there is none or somebody is at it. */
async function claim(now: Date): Promise<DataExportInterface | null> {
  return DataExportModel.findOneAndUpdate(
    {
      state: "working",
      $or: [{ busyUntil: null }, { busyUntil: { $lt: now } }],
    },
    {
      $set: { busyUntil: new Date(now.getTime() + LEASE_MS) },
      $inc: { tries: 1 },
    },
    { new: true }
  ).lean<DataExportInterface>();
}

/**
 * Packs for about as long as this; stops at the end of a piece. True if
 * something is left. Never throws: a piece that failed is tried again.
 */
export async function workOnExport(budgetMs: number): Promise<boolean> {
  await dbConnect();
  const end = Date.now() + budgetMs;
  for (;;) {
    const doc = await claim(new Date());
    if (!doc) break;
    try {
      await packNext(doc, Math.min(Date.now() + PIECE_MS, end));
    } catch (error) {
      console.error("DATA_EXPORT_PIECE_FAILED", String(doc._id), error);
      await afterFailure(doc);
      break;
    }
    // A piece takes a while: none is started that could not be finished.
    if (Date.now() + PIECE_MS / 3 > end) break;
  }
  return !!(await DataExportModel.exists({ state: "working" }));
}

async function packNext(
  doc: DataExportInterface,
  until: number
): Promise<void> {
  const { days } = await featureConfig("dataExport");
  const { stage } = doc.position;
  const number = doc.parts.filter(({ kind }) => kind === stage).length + 1;
  const piece =
    stage === "records"
      ? await packRecords(doc.position, {
          number,
          days,
          until,
          now: new Date(doc.createdAt),
        })
      : await packFiles(doc.position, {
          until,
          giveUp: doc.tries >= GIVE_UP_FILE,
        });
  const parts: ExportPart[] = piece.singles.map((single) => ({
    ...single,
    id: newId(),
  }));
  let stored = "";
  if (piece.zip) {
    const name = `${stage === "records" ? "Daten" : "Dateien"} ${number}.zip`;
    const file = await storeSubmitFile({
      submitId: String(doc._id),
      filename: name,
      contentType: "application/zip",
      bytes: piece.zip,
    });
    stored = file.filePath;
    parts.unshift({
      id: newId(),
      name,
      kind: stage,
      count: piece.count,
      size: piece.zip.byteLength,
      filePath: stored,
    });
  }
  const isSaved = await save(doc, piece, parts, days);
  if (!isSaved) {
    // Somebody else went on in the meantime: theirs counts.
    if (stored) await askForRemoval([stored]);
    return;
  }
  if (!piece.next) await tellReady(doc, days);
}

const newId = (): string => randomBytes(8).toString("hex");

async function save(
  doc: DataExportInterface,
  piece: Piece,
  parts: ExportPart[],
  days: number
): Promise<boolean> {
  const now = new Date();
  const isAtFiles =
    doc.position.stage === "records" && piece.next?.stage === "files";
  const { matchedCount } = await DataExportModel.updateOne(
    { _id: doc._id, state: "working", busyUntil: doc.busyUntil },
    {
      $set: {
        busyUntil: null,
        tries: 0,
        ...(piece.next
          ? { position: piece.next }
          : {
              state: "ready",
              doneAt: now,
              expiresAt: new Date(now.getTime() + days * DAY_MS),
            }),
        ...(isAtFiles ? { toLookAt: await recordsWithFiles() } : {}),
      },
      $inc: { looked: piece.looked },
      $push: {
        parts: { $each: parts },
        missing: { $each: piece.missing },
      },
    }
  );
  return matchedCount > 0;
}

/** The next try waits a little; after several it is over. */
async function afterFailure(doc: DataExportInterface): Promise<void> {
  const now = new Date();
  await DataExportModel.updateOne(
    { _id: doc._id, state: "working", busyUntil: doc.busyUntil },
    doc.tries >= GIVE_UP
      ? { $set: { state: "failed", busyUntil: null, expiresAt: now } }
      : {
          $set: { busyUntil: new Date(now.getTime() + doc.tries * 5_000) },
        }
  );
}

/** To the admin who asked, or to all of them if that one is none any more. */
async function tellReady(
  doc: DataExportInterface,
  days: number
): Promise<void> {
  try {
    const [company, origin, admins, person] = await Promise.all([
      findCompany(currentCompanyId()),
      backgroundOrigin(),
      membersWithRights(ADMIN_RIGHTS),
      User.findById(doc.askedBy, "emailAddress").lean<{
        emailAddress?: string;
      }>(),
    ]);
    const own = admins.some(({ userId }) => userId === String(doc.askedBy))
      ? (person?.emailAddress ?? "")
      : "";
    const until = todayInVienna(new Date(Date.now() + days * DAY_MS));
    await mailFromOperator(
      isEmail(own) ? [own] : await adminAddresses(),
      buildDashboardMail({
        subject: "Ihre Daten sind bereit",
        paragraphs: [
          `Die Daten von ${company?.name ?? "Ihrer Firma"} sind zusammengestellt. Sie können sie bis ${formatDay(until)} im Dashboard holen. Danach werden die Pakete gelöscht.`,
          "Zum Holen müssen Sie angemeldet sein. Das geht nur als Administrator der Firma.",
        ],
        button: { label: "Daten holen", url: `${origin}${DATA_PATH}` },
      })
    );
  } catch (error) {
    // They are there with or without the mail.
    console.error("DATA_EXPORT_MAIL_FAILED", error);
  }
}

// --- What is over ---------------------------------------------------------

const overFilter = (now: Date) => ({
  state: { $in: ["ready", "failed"] },
  expiresAt: { $lte: now },
  "parts.0": { $exists: true },
});

/** Takes away the packages nobody can fetch any more. */
export async function tidyExports(now = new Date()): Promise<void> {
  const over = await DataExportModel.find(overFilter(now)).lean<
    DataExportInterface[]
  >();
  for (const { _id, state, parts } of over) {
    // A big file on its own is still the one of the project.
    await askForRemoval(
      parts.filter(({ kind }) => kind !== "single").map((part) => part.filePath)
    );
    await DataExportModel.updateOne(
      { _id },
      {
        $set: {
          parts: [],
          missing: [],
          ...(state === "ready" ? { state: "expired" } : {}),
        },
      }
    );
  }
}

/**
 * For the background: goes on where something is left, in every company and
 * whatever its state. Only looks which company that is. True if there is
 * still something to do.
 */
export async function workEverywhere(
  budgetMs: number,
  only?: string
): Promise<boolean> {
  if (!(await isOnAtOperator())) return false;
  const end = Date.now() + budgetMs;
  const waiting = await acrossCompanies("dataExports", () =>
    DataExportModel.distinct("tenantId", {
      $or: [{ state: "working" }, overFilter(new Date())],
    })
  );
  const companyIds = (waiting as string[]).filter((id) => !only || id === only);
  let isLeft = false;
  for (const companyId of companyIds) {
    const rest = end - Date.now();
    if (rest < PIECE_MS / 3) return true;
    try {
      const left = await runAsCompany(companyId, async () => {
        await tidyExports();
        return workOnExport(rest);
      });
      isLeft ||= left;
    } catch (error) {
      console.error("DATA_EXPORT_FAILED", companyId, error);
    }
  }
  return isLeft;
}

const isOnAtOperator = (): Promise<boolean> =>
  runAsCompany(OPERATOR_ID, () => isFeatureOn("dataExport"));
