/**
 * Reads photos from the storage for a PDF. Server only, and the only place
 * of the papers that reads a file.
 */
import { timeLimit, TimeLimitError } from "../platform/timeLimit";
import { readStoredFile } from "../storage/storedFiles";
import type { PaperPhoto } from "./papers";
import { PAPER_LIMITS, PHOTOS_TOO_LARGE } from "./papers";

export interface PhotoData extends Pick<PaperPhoto, "caption" | "section"> {
  dataUri: string;
}

/** 422 with a German text. */
export class PhotoError extends Error {
  readonly status = 422;
}

/** By the first bytes: the stored type comes from the browser. */
export function photoType(bytes: Buffer): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
  return bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
    ? "image/webp"
    : null;
}

/** For all photos together; making the PDF needs the rest of the minute. */
const READ_MS = 20_000;

type Read = (path: string) => Promise<{ bytes: Buffer }>;

/** The photos as part of the page. Throws a PhotoError if one is missing. */
export async function readPhotos(
  photos: readonly PaperPhoto[],
  read: Read = readStoredFile
): Promise<PhotoData[]> {
  const within = timeLimit(READ_MS);
  const loaded = await Promise.all(
    photos.map(async ({ file, caption, section }) => {
      const { bytes } = await within(() => read(file.filePath)).catch(
        (error: unknown) => {
          console.error("PAPER_PHOTO_FAILED", error);
          throw new PhotoError(
            error instanceof TimeLimitError
              ? "Die Fotos laden gerade zu langsam. Bitte gleich noch einmal versuchen."
              : `Das Foto „${file.name}“ konnte nicht geladen werden.`
          );
        }
      );
      const type = photoType(bytes);
      if (!type) {
        throw new PhotoError(
          `Das Foto „${file.name}“ lässt sich nicht drucken. Bitte als JPG oder PNG hochladen.`
        );
      }
      return { bytes, type, caption, section };
    })
  );
  const size = loaded.reduce((sum, { bytes }) => sum + bytes.length, 0);
  if (size > PAPER_LIMITS.photoBytes) throw new PhotoError(PHOTOS_TOO_LARGE);
  return loaded.map(({ bytes, type, caption, section }) => ({
    caption,
    section,
    dataUri: `data:${type};base64,${bytes.toString("base64")}`,
  }));
}
