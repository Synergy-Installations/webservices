/** Photos and files of an Anfrage: which ones may be stored — pure. */
import { sanitizeStoredFile, StoredFile } from "../auth/submitInput";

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
  const [area, dashboard, folder, name, ...rest] = filePath
    .replace(/^\/+/, "")
    .split("/");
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
