/**
 * „Unterschrift am Handy“: what is signed, by whom, and how the drawn name is
 * kept — pure, for the server and the browser.
 *
 * What somebody signs is written down once more in full (`SignedContent`),
 * with a checksum over it. The page shows exactly this, the PDF is made of it,
 * and after that nobody can change it, whatever happens to the Anfrage.
 */
import { isObject, readText } from "../platform/inputs";
import type { StoredFile } from "../auth/submitInput";

export const SIGNED_KINDS = {
  acceptance: "Abnahmeprotokoll",
  extraService: "Zusatzleistung",
} as const;
export type SignedKind = keyof typeof SIGNED_KINDS;

export const isSignedKind = (value: unknown): value is SignedKind =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(SIGNED_KINDS, value);

/** Below every signature, on the screen and on paper. */
export const SIGNATURE_HINT =
  "Das ist eine einfache elektronische Unterschrift. Sie hält fest, wer was wann bestätigt hat. Wo ein Gesetz die Schriftform verlangt, ersetzt sie die Unterschrift auf Papier nicht.";

export const SIGNATURE_SIDES = {
  customer: "Kunde",
  company: "Ausführende Firma",
} as const;
export type SignatureSide = keyof typeof SIGNATURE_SIDES;

/** Who has to sign. */
export const SIDES_OF: Record<SignedKind, readonly SignatureSide[]> = {
  acceptance: ["customer", "company"],
  extraService: ["customer"],
};

/** One line drawn without lifting the finger: x, y, x, y, … */
export type Stroke = number[];

export interface Signature {
  side: SignatureSide;
  name: string;
  strokes: Stroke[];
}

/** The field one draws in; every number lies inside. */
export const PAD = { width: 1000, height: 360 } as const;
export const SIGNATURE_LIMITS = {
  name: 120,
  place: 200,
  strokes: 200,
  /** Numbers of all strokes together. */
  numbers: 12_000,
  /** Shorter than that is a slip of the finger. */
  length: 120,
} as const;

/** How far the finger went altogether. */
export const lengthOf = (strokes: readonly Stroke[]): number =>
  strokes.reduce((sum, stroke) => {
    let length = 0;
    for (let index = 2; index + 1 < stroke.length; index += 2) {
      length += Math.hypot(
        stroke[index] - stroke[index - 2],
        stroke[index + 1] - stroke[index - 1]
      );
    }
    return sum + length;
  }, 0);

export const isDrawn = (strokes: readonly Stroke[]): boolean =>
  lengthOf(strokes) >= SIGNATURE_LIMITS.length;

/** Only whole numbers inside the field: nothing else gets onto a page. */
export function readStrokes(value: unknown): Stroke[] | null {
  if (!Array.isArray(value) || value.length > SIGNATURE_LIMITS.strokes) {
    return null;
  }
  const strokes: Stroke[] = [];
  let numbers = 0;
  for (const stroke of value) {
    if (!Array.isArray(stroke) || stroke.length % 2 || !stroke.length) {
      return null;
    }
    numbers += stroke.length;
    if (numbers > SIGNATURE_LIMITS.numbers) return null;
    const isInside = stroke.every(
      (number, index) =>
        Number.isInteger(number) &&
        number >= 0 &&
        number <= (index % 2 ? PAD.height : PAD.width)
    );
    if (!isInside) return null;
    strokes.push([...stroke]);
  }
  return strokes;
}

/** The `d` of a path; a dot is a very short line. */
export const strokePath = (stroke: Stroke): string => {
  const points: string[] = [];
  for (let index = 0; index + 1 < stroke.length; index += 2) {
    points.push(`${stroke[index]} ${stroke[index + 1]}`);
  }
  return points.length === 1
    ? `M${points[0]}l1 0`
    : `M${points[0]}L${points.slice(1).join(" ")}`;
};

/** As a picture that is part of a page. */
export function signaturePicture(strokes: readonly Stroke[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAD.width} ${PAD.height}" fill="none" stroke="#111827" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${strokes
    .map((stroke) => `<path d="${strokePath(stroke)}"/>`)
    .join("")}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export interface SigningInput {
  /** The checksum of what the page showed. */
  hash: string;
  place: string;
  signatures: Signature[];
}

/** Errors by „place“, „customer“ and „company“. */
export function parseSigning(
  body: unknown,
  kind: SignedKind
): { value: SigningInput } | { errors: Record<string, string> } {
  const input = isObject(body) ? body : {};
  const errors: Record<string, string> = {};
  const place = readText(input.place);
  if (!place) errors.place = "Bitte den Ort eintragen.";
  else if (place.length > SIGNATURE_LIMITS.place) {
    errors.place = `Bitte höchstens ${SIGNATURE_LIMITS.place} Zeichen.`;
  }
  const given = Array.isArray(input.signatures) ? input.signatures : [];
  const signatures = SIDES_OF[kind].flatMap((side): Signature[] => {
    const entry = given.find(
      (other) => isObject(other) && other.side === side
    ) as Record<string, unknown> | undefined;
    const name = readText(entry?.name).replace(/\s+/g, " ");
    const strokes = readStrokes(entry?.strokes);
    if (!name) errors[side] = "Bitte den Namen eintragen.";
    else if (name.length > SIGNATURE_LIMITS.name) {
      errors[side] = `Bitte höchstens ${SIGNATURE_LIMITS.name} Zeichen.`;
    } else if (!strokes || !isDrawn(strokes)) {
      errors[side] = "Bitte im Feld unterschreiben.";
    } else return [{ side, name, strokes }];
    return [];
  });
  return Object.keys(errors).length
    ? { errors }
    : { value: { hash: readText(input.hash), place, signatures } };
}

/** What stands above the signatures. Plain text, nothing is looked up later. */
export interface SignedContent {
  title: string;
  facts: (readonly [label: string, value: string])[];
  parts: SignedPart[];
  /** What the signature says. */
  statement: string;
}

export interface SignedPart {
  title: string;
  text: string;
  photos: Pick<StoredFile, "name" | "filePath">[];
}

/** The same content always gives the same text, for the checksum. */
export const contentText = (
  content: SignedContent,
  about: { submitId: string; kind: SignedKind; itemId: string }
): string =>
  JSON.stringify([
    about.submitId,
    about.kind,
    about.itemId,
    content.title,
    content.facts.map(([label, value]) => [label, value]),
    content.parts.map(({ title, text, photos }) => [
      title,
      text,
      photos.map(({ name, filePath }) => [name, filePath]),
    ]),
    content.statement,
  ]);

export interface SignedDocument {
  _id: string;
  submitId: string;
  kind: SignedKind;
  /** The Abnahmeprotokoll or the Zusatzleistung. */
  itemId: string;
  content: SignedContent;
  hash: string;
  signatures: Signature[];
  place: string;
  signedAt: Date | string;
  /** Whose login it was. */
  signedBy: string;
  pdf: StoredFile | null;
}

/** For the lists: no drawn names, no contents. */
export interface SignedRow {
  _id: string;
  kind: SignedKind;
  itemId: string;
  title: string;
  place: string;
  signedAt: string;
  names: string[];
}

export const signedRow = (signed: SignedDocument): SignedRow => ({
  _id: signed._id,
  kind: signed.kind,
  itemId: signed.itemId,
  title: signed.content.title,
  place: signed.place,
  signedAt: new Date(signed.signedAt).toISOString(),
  names: signed.signatures.map(({ name }) => name),
});
