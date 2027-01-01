/** Example pictures for the requirements of a service. Pure. */
import { PICTURE_ID } from "./definition";

/** The browser makes photos smaller before it sends them. */
export const MAX_PICTURE_BYTES = 1_500_000;
/** More than a company can need; keeps a mistake from filling the database. */
export const MAX_PICTURES = 400;

const KINDS = [
  { type: "image/jpeg", start: [0xff, 0xd8, 0xff] },
  {
    type: "image/png",
    start: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
] as const;

/** What it is follows from its bytes, never from its name. */
export function checkPicture(
  bytes: Uint8Array
): { type: string } | { error: string } {
  if (!bytes.length) return { error: "Bitte ein Bild auswählen." };
  if (bytes.length > MAX_PICTURE_BYTES) {
    return { error: "Das Bild ist zu groß. Bitte ein kleineres wählen." };
  }
  const kind = KINDS.find(({ start }) =>
    start.every((byte, index) => bytes[index] === byte)
  );
  return kind
    ? { type: kind.type }
    : { error: "Bitte ein Foto als JPG oder PNG auswählen." };
}

/** Where the browser loads it; null without one. */
export const picturePath = (picture: string): string | null =>
  PICTURE_ID.test(picture)
    ? `/at-AT/api/dashboard/services/pictures/${picture}`
    : null;
