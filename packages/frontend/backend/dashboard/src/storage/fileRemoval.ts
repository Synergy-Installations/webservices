/**
 * Files that go for good: those of a deleted message and everything uploaded
 * for a deleted Anfrage. Only the nightly task has the key of the storage, so
 * the dashboard writes down what has to go (trigger/removeFiles.ts). Nothing
 * outside the folders of the Anfragen of a company is ever touched. Server
 * only.
 */
import type { ClientSession, Model } from "mongoose";
import { loadProjectValues } from "../builder/customValueStore";
import Acceptance from "../db/models/acceptance";
import Asset from "../db/models/asset";
import ExtraService from "../db/models/extraService";
import FileRemoval from "../db/models/fileRemoval";
import HandoverFolder from "../db/models/handoverFolder";
import ImportRun from "../db/models/importRun";
import Invoice from "../db/models/invoice";
import Message from "../db/models/message";
import Offer from "../db/models/offer";
import ProjectRequest from "../db/models/projectRequest";
import SignedDocument from "../db/models/signedDocument";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Task from "../db/models/task";
import WorkDocument from "../db/models/workDocument";
import { currentCompanyId } from "../platform/companyContext";
import { companyRoot, isFileOfCompany } from "./companyFolder";
import { type FileStorage, isSafeName } from "./funnelUploadRetention";
import {
  answerFiles,
  isFolderOfSubmit,
  isProjectFilePath,
  isQuestionnaireFilePath,
  submitOfPath,
} from "./submitFiles";

/**
 * Everything that can hold a file of an Anfrage. Whoever stores the path of a
 * file somewhere else adds the place here, or its files are deleted with a
 * message they were also sent in. A test finds fields that are missing
 * (__tests__/fileHolders.test.ts). „Eigene Felder“ are asked on their own
 * below: their values have no fixed names.
 */
export const HOLDERS: readonly [Model<any>, ...string[]][] = [
  [Submit, "assets.filePath"],
  [Message, "assets.filePath"],
  [Step, "assets.filePath", "tasks.photos.filePath"],
  [Asset, "asset.filePath"],
  [Task, "photos.filePath"],
  [ExtraService, "photos.filePath"],
  [Acceptance, "defects.photos.filePath"],
  [SignedDocument, "content.parts.photos.filePath", "pdf.filePath"],
  [WorkDocument, "photos.file.filePath", "pdf.filePath"],
  [HandoverFolder, "items.filePath"],
  [Offer, "pdf.filePath"],
  [Invoice, "pdf.filePath"],
  [ProjectRequest, "answer.files.filePath", "drafts.filePath"],
  [ImportRun, "files.filePath"],
];

const plain = (filePath: string) => filePath.replace(/^\/+/, "");

/** The paths of a list of files as it is stored. */
export const pathsOf = (files: unknown): string[] =>
  (Array.isArray(files) ? files : []).flatMap((file) =>
    typeof file?.filePath === "string" ? file.filePath : []
  );

/** A field takes only files that were uploaded for its own Anfrage. */
async function isInOwnField(filePath: string): Promise<boolean> {
  const submitId = submitOfPath(filePath);
  if (!submitId) return false;
  return (await loadProjectValues(submitId)).some(({ values }) =>
    Object.values(values)
      .flat()
      .some((value) => {
        const path = (value as { filePath?: unknown } | null)?.filePath;
        return typeof path === "string" && plain(path) === filePath;
      })
  );
}

/** So many Anfragen are read at once to look at their answers. */
const ANSWERS_PAGE = 200;

/**
 * Every file the answers of an Anfrage of the company name, and what was
 * promised to stay with it. They have no fixed names, so the database cannot
 * be asked for a path.
 */
async function filesInAnswers(): Promise<Set<string>> {
  const found = new Set<string>();
  let last: unknown = null;
  for (;;) {
    const page = await Submit.find(
      last ? { _id: { $gt: last } } : {},
      "data keptUploads"
    )
      .sort({ _id: 1 })
      .limit(ANSWERS_PAGE)
      .lean<{ _id: unknown; data?: unknown; keptUploads?: string[] }[]>();
    for (const { data, keptUploads = [] } of page) {
      for (const path of [...pathsOf(answerFiles(data)), ...keptUploads]) {
        found.add(plain(path));
      }
    }
    if (page.length < ANSWERS_PAGE) return found;
    last = page[page.length - 1]._id;
  }
}

async function isStillUsed(filePath: string): Promise<boolean> {
  const spelled = { $in: [`/${filePath}`, filePath] };
  for (const [model, ...fields] of HOLDERS) {
    const found = await model
      .findOne({ $or: fields.map((field) => ({ [field]: spelled })) }, "_id")
      .lean();
    if (found) return true;
  }
  return isInOwnField(filePath);
}

/** Does this file hang somewhere already? For whoever only names a path. */
export const isFileUsed = (filePath: string): Promise<boolean> =>
  isStillUsed(plain(filePath));

/** Every file that something of the company of the frame still needs. */
export async function filesInUse(): Promise<Set<string>> {
  const found = new Set<string>();
  for (const [model, ...fields] of HOLDERS) {
    for (const field of fields) {
      for (const path of await model.distinct(field, {})) {
        if (typeof path === "string") found.add(plain(path));
      }
    }
  }
  return found;
}

/** Ours, and a file of an Anfrage: nothing else is ever deleted here. */
const mayGo = (filePath: string) =>
  (isProjectFilePath(filePath) || isQuestionnaireFilePath(filePath)) &&
  isFileOfCompany(filePath, currentCompanyId());

/**
 * Call it before the last mention of the files goes: a file that is still
 * used when the run comes simply stays.
 */
export async function askForRemoval(
  filePaths: readonly string[],
  session?: ClientSession
): Promise<void> {
  for (const filePath of filePaths.map(plain).filter(mayGo)) {
    await FileRemoval.updateOne(
      { filePath },
      { $setOnInsert: { askedAt: new Date() } },
      { upsert: true, session }
    );
  }
}

/** Where the folders of all Anfragen of the company are. */
const projectFolders = () =>
  `${companyRoot("user-upload", currentCompanyId())}dashboard/`;

/**
 * Everything that was ever uploaded for an Anfrage, also what nobody saved or
 * what was taken out of it before. Part of deleting it: if that fails, the
 * files stay as well.
 */
export async function askForProjectRemoval(
  submitId: string,
  session: ClientSession
): Promise<void> {
  await FileRemoval.updateOne(
    // The slash at the end marks the whole Anfrage.
    { filePath: `${projectFolders()}${submitId}/` },
    { $setOnInsert: { askedAt: new Date() } },
    { upsert: true, session }
  );
}

/**
 * What the visitor sent with the questionnaire is not in the folder of the
 * Anfrage: what its answers name, and what was kept for it even if somebody
 * took it out of the answers since. Call it while the Anfrage is still there.
 */
export async function askForAnswerRemoval(
  submitId: string,
  session: ClientSession
): Promise<void> {
  const submit = await Submit.findById(submitId, "data keptUploads", {
    session,
  }).lean<{ data?: unknown; keptUploads?: string[] }>();
  await askForRemoval(
    [...pathsOf(answerFiles(submit?.data)), ...(submit?.keptUploads ?? [])],
    session
  );
}

/** The Anfrage of an entry for a whole Anfrage of this company, or null. */
function wholeProject(filePath: string): string | null {
  const folders = projectFolders();
  if (!filePath.startsWith(folders)) return null;
  return (
    filePath.slice(folders.length).match(/^([0-9a-f]{24})\/$/i)?.[1] ?? null
  );
}

/** So many in one run; the rest waits for the next night. */
const MAX_FILES = 500;

export interface RemovalResult {
  removed: number;
  /** In use somewhere else, so they stay. */
  kept: number;
  /** The storage did not answer; they get another try. */
  failed: number;
}

/** For the nightly task, in the frame of a company. */
export async function removeWaitingFiles(
  storage: FileStorage
): Promise<RemovalResult> {
  const result: RemovalResult = { removed: 0, kept: 0, failed: 0 };
  let left = MAX_FILES;
  const attempt = async (path: string): Promise<boolean> => {
    left--;
    try {
      await storage.remove(path);
      return true;
    } catch (error) {
      // Without the path: file names can have a customer in them.
      console.error("FILE_NOT_REMOVED", error);
      result.failed++;
      return false;
    }
  };

  let inAnswers: Set<string> | null = null;
  const isKept = async (filePath: string): Promise<boolean> => {
    if (!mayGo(filePath) || (await isStillUsed(filePath))) return true;
    if (!isQuestionnaireFilePath(filePath)) return false;
    inAnswers ??= await filesInAnswers();
    return inAnswers.has(filePath);
  };

  /** False: something is left to do in the next night. */
  const removeFile = async (filePath: string): Promise<boolean> => {
    if (await isKept(filePath)) {
      result.kept++;
      return true;
    }
    if (left <= 0 || !(await attempt(filePath))) return false;
    result.removed++;
    return true;
  };

  let folders: string[] | null = null;
  const removeProject = async (submitId: string): Promise<boolean> => {
    // Only what is really gone. An Anfrage that is there keeps its files.
    if (await Submit.exists({ _id: submitId })) return true;
    const root = projectFolders();
    folders ??= (await storage.list(root))
      .filter(({ IsDirectory }) => IsDirectory)
      .map(({ ObjectName }) => ObjectName)
      .filter(isSafeName);
    let isDone = true;
    for (const name of folders.filter((folder) =>
      isFolderOfSubmit(folder, submitId)
    )) {
      const folder = `${root}${name}/`;
      const entries = await storage.list(folder);
      const keptBefore = result.kept;
      let isEmpty = true;
      for (const { ObjectName, IsDirectory } of entries) {
        if (left <= 0) return false;
        // Nobody creates folders in there; whatever it is, it stays.
        if (IsDirectory || !isSafeName(ObjectName)) isEmpty = false;
        else if (!(await removeFile(`${folder}${ObjectName}`))) isDone = false;
      }
      if (isDone && isEmpty && result.kept === keptBefore) {
        isDone = await attempt(folder);
      }
    }
    return isDone;
  };

  const waiting = await FileRemoval.find({})
    .sort({ askedAt: 1 })
    .limit(MAX_FILES)
    .lean<{ _id: unknown; filePath: string }[]>();
  for (const { _id, filePath } of waiting) {
    if (left <= 0) break;
    const submitId = wholeProject(filePath);
    let isDone = false;
    try {
      isDone = await (submitId
        ? removeProject(submitId)
        : removeFile(filePath));
    } catch (error) {
      // The storage did not even list its files: the others still go.
      console.error("FILES_NOT_REMOVED", error);
      result.failed++;
    }
    if (isDone) await FileRemoval.deleteOne({ _id });
  }
  return result;
}
