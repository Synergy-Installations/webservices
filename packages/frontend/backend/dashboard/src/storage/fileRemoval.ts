/**
 * Files that go for good, e.g. those of a deleted message. Only the nightly
 * task has the key of the storage, so the dashboard writes down what has to
 * go (trigger/removeFiles.ts). Server only.
 */
import type { Model } from "mongoose";
import Acceptance from "../db/models/acceptance";
import Asset from "../db/models/asset";
import ExtraService from "../db/models/extraService";
import FileRemoval from "../db/models/fileRemoval";
import HandoverFolder from "../db/models/handoverFolder";
import Invoice from "../db/models/invoice";
import Message from "../db/models/message";
import Offer from "../db/models/offer";
import SignedDocument from "../db/models/signedDocument";
import Step from "../db/models/step";
import Task from "../db/models/task";
import WorkDocument from "../db/models/workDocument";
import { currentCompanyId } from "../platform/companyContext";
import { isFileOfCompany } from "./companyFolder";
import type { FileStorage } from "./funnelUploadRetention";
import { isProjectFilePath } from "./submitFiles";

/**
 * Everything that can hold a file of an Anfrage. Whoever stores the path of a
 * file somewhere else adds the place here, or its files are deleted with a
 * message they were also sent in.
 */
const HOLDERS: readonly [Model<any>, ...string[]][] = [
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
];

const plain = (filePath: string) => filePath.replace(/^\/+/, "");

async function isStillUsed(filePath: string): Promise<boolean> {
  const spelled = { $in: [`/${filePath}`, filePath] };
  for (const [model, ...fields] of HOLDERS) {
    const found = await model
      .findOne({ $or: fields.map((field) => ({ [field]: spelled })) }, "_id")
      .lean();
    if (found) return true;
  }
  return false;
}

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
  isProjectFilePath(filePath) && isFileOfCompany(filePath, currentCompanyId());

/**
 * Call it before the last mention of the files goes: a file that is still
 * used when the run comes simply stays.
 */
export async function askForRemoval(
  filePaths: readonly string[]
): Promise<void> {
  for (const filePath of filePaths.map(plain).filter(mayGo)) {
    await FileRemoval.updateOne(
      { filePath },
      { $setOnInsert: { askedAt: new Date() } },
      { upsert: true }
    );
  }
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
  storage: Pick<FileStorage, "remove">
): Promise<RemovalResult> {
  const result: RemovalResult = { removed: 0, kept: 0, failed: 0 };
  const waiting = await FileRemoval.find({})
    .sort({ askedAt: 1 })
    .limit(MAX_FILES)
    .lean<{ _id: unknown; filePath: string }[]>();
  for (const { _id, filePath } of waiting) {
    if (!mayGo(filePath) || (await isStillUsed(filePath))) {
      result.kept++;
    } else {
      try {
        await storage.remove(filePath);
        result.removed++;
      } catch (error) {
        // Without the path: file names can have a customer in them.
        console.error("FILE_NOT_REMOVED", error);
        result.failed++;
        continue;
      }
    }
    await FileRemoval.deleteOne({ _id });
  }
  return result;
}
