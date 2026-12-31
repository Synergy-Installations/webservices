/**
 * A logo someone uploads: only PNG, JPG and cleaned SVG get through, by what
 * is in the file and not by its name. Server only.
 */
import { createHash } from "node:crypto";
import { type LogoExtension, LOGO_TYPES } from "./logoAddress";
import { cleanSvg } from "./svg";

/** Larger is no logo; it also becomes part of every PDF. */
export const MAX_LOGO_BYTES = 300_000;
const MAX_PIXELS = 4000;

export interface CheckedLogo {
  /** Made of the content: another logo, another name. */
  name: string;
  type: (typeof LOGO_TYPES)[LogoExtension];
  bytes: Buffer;
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG = Buffer.from([0xff, 0xd8, 0xff]);

const named = (extension: LogoExtension, bytes: Buffer): CheckedLogo => ({
  name: `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${extension}`,
  type: LOGO_TYPES[extension],
  bytes,
});

/** The logo as it is stored, or a German sentence about what is wrong. */
export function checkLogo(
  bytes: Buffer
): { value: CheckedLogo } | { error: string } {
  if (!bytes.length) return { error: "Bitte eine Datei auswählen." };
  if (bytes.length > MAX_LOGO_BYTES) {
    return {
      error: `Die Datei ist zu groß. Bitte höchstens ${MAX_LOGO_BYTES / 1000} KB.`,
    };
  }
  if (bytes.subarray(0, PNG.length).equals(PNG)) {
    if (bytes.length < 33 || bytes.toString("latin1", 12, 16) !== "IHDR") {
      return { error: "Diese Datei ist beschädigt." };
    }
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height) return { error: "Diese Datei ist beschädigt." };
    return Math.max(width, height) > MAX_PIXELS
      ? { error: `Bitte höchstens ${MAX_PIXELS} Bildpunkte breit und hoch.` }
      : { value: named("png", bytes) };
  }
  if (bytes.subarray(0, JPG.length).equals(JPG)) {
    return { value: named("jpg", bytes) };
  }
  const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
  if (/<svg[\s>]/i.test(text.slice(0, 20_000))) {
    const clean = cleanSvg(text);
    return clean
      ? { value: named("svg", Buffer.from(clean, "utf8")) }
      : {
          error:
            "Dieses SVG kann nicht gelesen werden. Bitte als PNG speichern und noch einmal versuchen.",
        };
  }
  return { error: "Bitte ein Bild als PNG, JPG oder SVG auswählen." };
}
