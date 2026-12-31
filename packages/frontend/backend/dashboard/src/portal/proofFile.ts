/** Proofs of qualifications: what may be uploaded. Pure. */
import { QUALIFICATION_LIMITS } from "./qualifications";

const TYPES = [
  { type: "application/pdf", starts: [0x25, 0x50, 0x44, 0x46] },
  { type: "image/png", starts: [0x89, 0x50, 0x4e, 0x47] },
  { type: "image/jpeg", starts: [0xff, 0xd8, 0xff] },
] as const;

/** What the file really is, whatever it is called; null if nothing of ours. */
export const proofType = (bytes: Uint8Array): string | null =>
  TYPES.find(({ starts }) => starts.every((byte, i) => bytes[i] === byte))
    ?.type ?? null;

export const PROOF_PROBLEM = `Bitte ein PDF oder Foto (JPG, PNG) mit höchstens ${
  QUALIFICATION_LIMITS.bytes / 1_000_000
} MB nehmen.`;

/** A name that is safe in a download. */
export const proofName = (name: string): string =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"\\/<>|:*?]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(-120) || "Nachweis";
