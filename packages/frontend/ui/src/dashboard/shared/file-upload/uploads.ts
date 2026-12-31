import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";

/** A file in an upload field. */
export interface UploadFile extends AssetInterface {
  status: "uploading" | "uploaded" | "error" | string;
  /** The picture from this device; only for the screen, never sent. */
  previewUrl?: string;
}

/** What is stored of an uploaded file, without what only the screen needs. */
export const storedFileOf = ({
  name,
  size,
  type,
  filePath,
  status,
  createdAt,
}: UploadFile): AssetInterface => ({
  name,
  size,
  type,
  filePath,
  status,
  createdAt,
});

/** Frees the pictures once the list is no longer on the screen. */
export const releasePreviews = (files: readonly UploadFile[]) =>
  files.forEach((file) => {
    if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
  });

/**
 * What „Speichern“ sends after the files of a step were edited: only the
 * difference, so files others added in the meantime stay.
 */
export function fileChanges(
  before: readonly AssetInterface[],
  after: readonly UploadFile[]
): { addAssets: AssetInterface[]; removeAssets: string[] } {
  // Files that did not arrive are not worth keeping.
  const kept = after.filter((file) => file.status !== "error");
  const paths = (files: readonly AssetInterface[]) =>
    new Set(files.map((file) => file.filePath));
  const [had, has] = [paths(before), paths(kept)];
  return {
    addAssets: kept
      .filter((file) => file.status === "uploaded" && !had.has(file.filePath))
      .map(storedFileOf),
    removeAssets: Array.from(had).filter((path) => !has.has(path)),
  };
}
