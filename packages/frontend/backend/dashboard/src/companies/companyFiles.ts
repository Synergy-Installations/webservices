/**
 * The files of a deleted company: its own folders in the storage are cleared,
 * except for what its kept invoices still need. Only the nightly task has the
 * key of the storage (trigger/removeFiles.ts). Server only.
 */
import CompanyModel from "../db/models/company";
import { dbConnect } from "../db/utils/mongodb";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { isOperatorId } from "../platform/tenant";
import { companyRoot } from "../storage/companyFolder";
import { filesInUse } from "../storage/fileRemoval";
import { type FileStorage, isSafeName } from "../storage/funnelUploadRetention";

/** Folders are only a few deep; more would be a mistake. */
const MAX_DEPTH = 8;

export interface ClearedCompany {
  companyId: string;
  removed: number;
  kept: number;
  /** The storage did not answer; the next night tries again. */
  failed: number;
  isDone: boolean;
}

/** Every deleted company whose files may still be there. */
export async function clearDeletedCompanies(
  storage: FileStorage,
  budgetMs: number
): Promise<ClearedCompany[]> {
  const until = Date.now() + budgetMs;
  await dbConnect();
  const waiting = await CompanyModel.find(
    { "deletion.finishedAt": { $ne: null }, "deletion.filesGoneAt": null },
    "_id"
  ).lean<{ _id: string }[]>();
  const cleared: ClearedCompany[] = [];
  for (const { _id } of waiting) {
    if (Date.now() >= until) break;
    if (isOperatorId(_id)) continue;
    cleared.push(await runAsCompany(_id, () => clearFolders(storage, until)));
  }
  return cleared;
}

async function clearFolders(
  storage: FileStorage,
  until: number
): Promise<ClearedCompany> {
  const companyId = currentCompanyId();
  const result = { companyId, removed: 0, kept: 0, failed: 0, isDone: false };
  const inUse = await filesInUse();
  const folders = [
    { path: companyRoot("user-upload", companyId), depth: 0 },
    { path: companyRoot("funnel-uploads", companyId), depth: 0 },
  ];
  for (let next = folders.pop(); next; next = folders.pop()) {
    const { path, depth } = next;
    for (const entry of await storage.list(path)) {
      if (Date.now() >= until) return result;
      if (!isSafeName(entry.ObjectName)) continue;
      const filePath = `${path}${entry.ObjectName}`;
      if (entry.IsDirectory) {
        if (depth < MAX_DEPTH) {
          folders.push({ path: `${filePath}/`, depth: depth + 1 });
        }
      } else if (inUse.has(filePath)) {
        result.kept++;
      } else {
        try {
          await storage.remove(filePath);
          result.removed++;
        } catch (error) {
          // Without the path: file names can have a customer in them.
          console.error("COMPANY_FILE_NOT_REMOVED", companyId, error);
          result.failed++;
        }
      }
    }
  }
  if (result.failed) return result;
  await CompanyModel.updateOne(
    { _id: companyId },
    { $set: { "deletion.filesGoneAt": new Date() } }
  );
  return { ...result, isDone: true };
}
