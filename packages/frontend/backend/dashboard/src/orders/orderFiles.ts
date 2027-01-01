/** Photos and files of an Anfrage: which ones may be stored — pure. */
import { sanitizeStoredFile, StoredFile } from "../auth/submitInput";
import { splitCompany } from "../storage/companyFolder";

/** Files with rights of their own; the others are in storage/submitFiles.ts. */
export const ORDER_FILE_KINDS = [
  /** Photo of a task (`itemId`: step). */
  "task",
  /** Photo of a Zusatzleistung (`itemId`: the service). */
  "extra",
  /** Photo on a paper for the site (`itemId`: the paper). */
  "paper",
  /** File of the Abschlussmappe (no `itemId`). */
  "handover",
  /** File in an own field of the company (`itemId`: the Anfrage). */
  "field",
  /** Photo of a Mangel (`itemId`: the Abnahmeprotokoll). */
  "acceptance",
  /** PDF with signatures (`itemId`: the signed document). */
  "signed",
  /** Handed over for a request, or about to be (`itemId`: the request). */
  "request",
] as const;
export type OrderFileKind = (typeof ORDER_FILE_KINDS)[number];

export interface OrderFileRef {
  submitId: string;
  kind: OrderFileKind;
  itemId?: string;
  filePath: string;
}

/** Address of such a file; the route checks login and rights. */
export function orderFileUrl(
  file: OrderFileRef,
  options: { download?: boolean } = {}
): string {
  const query = new URLSearchParams({ kind: file.kind });
  if (file.itemId) query.set("item", file.itemId);
  query.set("file", file.filePath);
  if (options.download) query.set("download", "1");
  return `/api/dashboard/submits/${encodeURIComponent(file.submitId)}/order-files?${query}`;
}

/** What a photo is uploaded for, if not for the files of a step. */
export const PHOTO_PURPOSES = ["task", "work", "defect"] as const;
export type PhotoPurpose = (typeof PHOTO_PURPOSES)[number];

const IMAGE_NAME = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

export const isImageFile = (file: {
  name?: string | null;
  type?: string | null;
}): boolean =>
  file.type?.startsWith("image/") || IMAGE_NAME.test(file.name ?? "");

/**
 * Was this file uploaded to this very Anfrage (see `buildUserUploadPath`)?
 * Otherwise somebody could name a file of another one.
 */
export function isUploadOfSubmit(filePath: string, submitId: string): boolean {
  // Each company but the operator has its own folder above.
  const path = splitCompany(filePath)?.path ?? "";
  const [area, dashboard, folder, name, ...rest] = path.split("/");
  return (
    area === "user-upload" &&
    dashboard === "dashboard" &&
    rest.length === 0 &&
    /^[0-9a-f]{24}$/i.test(submitId) &&
    (folder === submitId ||
      new RegExp(`^${submitId}-[0-9a-f]{24}$`, "i").test(folder ?? "")) &&
    /^[\w.-]+$/.test(name ?? "") &&
    !/^\.+$/.test(name)
  );
}

/** Photos the page uploaded to this Anfrage; each once, others are dropped. */
export function parseOrderPhotos(
  value: unknown,
  submitId: string,
  max: number
): StoredFile[] {
  const photos: StoredFile[] = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const photo = parseOrderPhoto(entry, submitId);
    if (photo && !photos.some((other) => other.filePath === photo.filePath)) {
      photos.push(photo);
    }
  }
  return photos.slice(0, max);
}

/** A photo the page just uploaded to this Anfrage, else null. */
export function parseOrderPhoto(
  value: unknown,
  submitId: string
): StoredFile | null {
  const file = sanitizeStoredFile(value);
  return file && isImageFile(file) && isUploadOfSubmit(file.filePath, submitId)
    ? { ...file, createdAt: file.createdAt ?? new Date() }
    : null;
}
