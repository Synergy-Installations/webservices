/**
 * The files in a ZIP. What a ZIP says about itself is never trusted: names
 * are only names (no folders, no way out of them), the size is counted before
 * anything is unpacked, and a ZIP in a ZIP stays closed. Pure, server only.
 */
import { unzipSync } from "fflate";

export interface PackedFile {
  name: string;
  bytes: Uint8Array;
}

/** More than that no list shrinks to; what does was made to fill the memory. */
const MAX_RATIO = 400;
const SMALL = 1024 * 1024;

/** What systems put beside the files, and what nobody meant to send. */
const isClutter = (path: string): boolean =>
  /(^|\/)(__MACOSX\/|\.|~\$|Thumbs\.db$|desktop\.ini$)/i.test(path);

const leavesItsFolder = (path: string): boolean =>
  /^([a-z]:|\/)/i.test(path) || path.split("/").includes("..");

export const ZIP_NOT_READABLE =
  "Dieses ZIP lässt sich nicht öffnen. Bitte die Dateien einzeln hochladen.";

export function unpackFiles(
  bytes: Uint8Array,
  limits: { files: number; unpacked: number }
): { files: PackedFile[]; skipped: string[] } | { error: string } {
  const skipped: string[] = [];
  let size = 0;
  let count = 0;
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(bytes, {
      filter: (file) => {
        const path = file.name.replace(/\\/g, "/");
        if (path.endsWith("/")) return false;
        if (leavesItsFolder(path) || /\.zip$/i.test(path)) {
          skipped.push(path.split("/").at(-1) ?? "");
          return false;
        }
        if (isClutter(path)) return false;
        count += 1;
        size += file.originalSize;
        if (count > limits.files) throw new Error("TOO_MANY");
        if (
          size > limits.unpacked ||
          (file.originalSize > SMALL &&
            file.originalSize > file.size * MAX_RATIO)
        ) {
          throw new Error("TOO_LARGE");
        }
        return true;
      },
    });
  } catch (error) {
    const { message } = error as Error;
    return {
      error:
        message === "TOO_MANY"
          ? `Im ZIP sind mehr als ${limits.files} Dateien. Bitte aufteilen.`
          : message === "TOO_LARGE"
            ? "Der Inhalt des ZIP ist zu groß. Bitte aufteilen."
            : ZIP_NOT_READABLE,
    };
  }
  const files = Object.entries(unpacked).map(([path, content]) => ({
    // Only the name: where it was says nothing here.
    name: path.replace(/\\/g, "/").split("/").at(-1) ?? "Datei",
    bytes: content,
  }));
  return files.length
    ? { files, skipped }
    : { error: "Im ZIP ist keine lesbare Datei." };
}
