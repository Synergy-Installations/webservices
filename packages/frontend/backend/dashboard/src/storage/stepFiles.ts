/**
 * Changing the files of a step without sending the whole list: two people who
 * add or remove files at the same moment both keep their change.
 */
import {
  MAX_FILES_PER_ITEM,
  sanitizeStoredFiles,
  type StoredFile,
} from "../auth/submitInput";
import { isObject } from "../platform/inputs";

export interface StepFileChanges {
  add: StoredFile[];
  /** `filePath` of the files to take out. */
  remove: string[];
}

/**
 * `addAssets` and `removeAssets` of a request; null if it changes no files.
 * A page opened before this existed still sends the whole list as `assets`:
 * its new files are added, but it cannot take out what others have added.
 */
export function pickStepFileChanges(
  body: unknown,
  submitId: string
): StepFileChanges | null {
  if (!isObject(body)) return null;
  const add = sanitizeStoredFiles(body.addAssets ?? body.assets, submitId);
  const added = new Set(add.map((file) => file.filePath));
  const remove = (Array.isArray(body.removeAssets) ? body.removeAssets : [])
    .slice(0, MAX_FILES_PER_ITEM * 4)
    .filter(
      (path): path is string =>
        typeof path === "string" && !!path && !added.has(path)
    );
  return add.length || remove.length ? { add, remove } : null;
}

/**
 * The single updates for the database, in this order. Each names only the
 * files it changes. Adding is safe to repeat: a file that is there already is
 * not added again.
 */
export function stepFileUpdates(changes: StepFileChanges): {
  filter: Record<string, unknown>;
  update: Record<string, unknown>;
}[] {
  return [
    ...(changes.remove.length
      ? [
          {
            filter: {},
            update: {
              $pull: { assets: { filePath: { $in: changes.remove } } },
            },
          },
        ]
      : []),
    ...changes.add.map((file) => ({
      filter: { "assets.filePath": { $ne: file.filePath } },
      update: { $push: { assets: file } },
    })),
  ];
}
