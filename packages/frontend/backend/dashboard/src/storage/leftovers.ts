/**
 * What formerly deleted Anfragen left behind: before 31.12.2026 their files
 * stayed in the storage, and before that some documents did. Only counts;
 * nothing is changed here. Server only, in the frame of a company.
 */
import Submit from "../db/models/submit";
import { currentCompanyId } from "../platform/companyContext";
import { SUBMIT_DELETION_STEPS } from "../platform/submitDeletion";
import { companyRoot } from "./companyFolder";
import { type FileStorage, isSafeName } from "./funnelUploadRetention";

export interface Leftovers {
  /** Anfragen that are gone, by the documents that still name them. */
  documents: Record<string, number>;
  /** Null without access to the storage. */
  storage: { projects: number; files: number } | null;
}

/** Those of these ids that belong to no Anfrage any more. */
async function gone(ids: readonly string[]): Promise<Set<string>> {
  const known = new Set(
    (await Submit.distinct("_id", { _id: { $in: ids } })).map(String)
  );
  return new Set(ids.filter((id) => !known.has(id)));
}

export async function countLeftovers(
  storage: Pick<FileStorage, "list"> | null
): Promise<Leftovers> {
  const documents: Record<string, number> = {};
  for (const { model, source } of SUBMIT_DELETION_STEPS) {
    if (!source) continue;
    const ids = (await source.distinct("submitId")).filter(Boolean).map(String);
    const without = await gone(ids);
    if (without.size) {
      documents[model] = await source.countDocuments({
        submitId: { $in: Array.from(without) },
      });
    }
  }
  if (!storage) return { documents, storage: null };

  const root = `${companyRoot("user-upload", currentCompanyId())}dashboard/`;
  const folders = (await storage.list(root)).flatMap(
    ({ IsDirectory, ObjectName }) => {
      const id = ObjectName.match(/^[0-9a-f]{24}(?=$|-|undefined$)/i)?.[0];
      return IsDirectory && id && isSafeName(ObjectName)
        ? [{ name: ObjectName, id }]
        : [];
    }
  );
  const without = await gone(Array.from(new Set(folders.map(({ id }) => id))));
  let files = 0;
  for (const { name, id } of folders) {
    if (!without.has(id)) continue;
    files += (await storage.list(`${root}${name}/`)).filter(
      ({ IsDirectory }) => !IsDirectory
    ).length;
  }
  return { documents, storage: { projects: without.size, files } };
}
