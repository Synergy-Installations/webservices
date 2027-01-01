/**
 * A paper for the site: what is stored, what may be sent, who sees it — pure.
 * Drafts are for the office; a Monteur gets the newest released version of
 * each kind, a customer none (their papers are in the Abschlussmappe).
 */
import type { StoredFile } from "../auth/submitInput";
import type { OrderRole } from "../auth/access";
import { isObject, readText } from "../platform/inputs";
import type { Release } from "../platform/release";
import {
  PAPER_KIND_KEYS,
  PaperKind,
  paperFields,
  photoSections,
} from "./paperKinds";
import type { PaperService } from "./serviceSheets";

export const PAPER_LIMITS = {
  text: 6_000,
  line: 300,
  caption: 200,
  photos: 24,
  /** All photos of a paper together, so that the PDF can be made. */
  photoBytes: 30 * 1024 * 1024,
  questions: 12,
  question: 300,
} as const;

export interface PaperPhoto {
  file: StoredFile;
  caption: string;
  /** Section it stands in (paperKinds.ts). */
  section: string;
}

export interface Paper {
  _id: string;
  kind: PaperKind;
  /**
   * The services it is about, as they were when it was started. Missing:
   * Photovoltaik alone, or nobody has chosen any.
   */
  services?: PaperService[];
  values: Record<string, string>;
  photos: PaperPhoto[];
  /** What Claude could not find; for the office, never on the paper. */
  questions: string[];
  /** Counts the changes, so that two people do not overwrite each other. */
  revision: number;
  release: Release;
  /** Of a released version, once it was made. */
  pdf?: StoredFile | null;
}

/** Only fields of this kind, as text and not too long. */
export function parsePaperValues(
  kind: PaperKind,
  input: unknown,
  services?: readonly PaperService[]
): Record<string, string> {
  const typed = isObject(input) ? input : {};
  const values: Record<string, string> = {};
  for (const field of paperFields(kind, services)) {
    const isLine = field.kind === "line";
    const value = readText(typed[field.key]).slice(
      0,
      isLine ? PAPER_LIMITS.line : PAPER_LIMITS.text
    );
    values[field.key] = isLine ? value.replace(/\s*\n\s*/g, ", ") : value;
  }
  return values;
}

/** Can Chromium print it? Photos from an iPhone (HEIC) only after an upload here. */
export const isPrintablePhoto = (file: {
  name?: string;
  type?: string;
}): boolean =>
  /^image\/(jpe?g|png|webp)$/i.test(file.type ?? "") ||
  /\.(jpe?g|png|webp)$/i.test(file.name ?? "");

/**
 * The chosen photos: [{ filePath, caption, section }]. Only files in `known`
 * count, so nobody can name a file they may not read.
 */
export function parsePaperPhotos(
  kind: PaperKind,
  input: unknown,
  known: readonly StoredFile[],
  services?: readonly PaperService[]
): { value: PaperPhoto[] } | { error: string } {
  const sections = photoSections(kind, services).map((section) => section.key);
  const photos: PaperPhoto[] = [];
  for (const entry of Array.isArray(input) ? input : []) {
    if (!isObject(entry)) continue;
    const file = known.find((other) => other.filePath === entry.filePath);
    const section = readText(entry.section);
    if (!file || !isPrintablePhoto(file) || !sections.includes(section)) {
      continue;
    }
    if (photos.some((photo) => photo.file.filePath === file.filePath)) continue;
    photos.push({
      file,
      section,
      caption: readText(entry.caption).slice(0, PAPER_LIMITS.caption),
    });
  }
  if (photos.length > PAPER_LIMITS.photos) {
    return { error: `Bitte höchstens ${PAPER_LIMITS.photos} Fotos auswählen.` };
  }
  const bytes = photos.reduce((sum, { file }) => sum + (file.size ?? 0), 0);
  return bytes > PAPER_LIMITS.photoBytes
    ? { error: PHOTOS_TOO_LARGE }
    : { value: photos };
}

export const PHOTOS_TOO_LARGE =
  "Die Fotos sind zusammen zu groß für ein PDF. Bitte weniger auswählen.";

export const parseQuestions = (input: unknown): string[] =>
  (Array.isArray(input) ? input : [])
    .map((question) => readText(question).slice(0, PAPER_LIMITS.question))
    .filter(Boolean)
    .slice(0, PAPER_LIMITS.questions);

const isOut = ({ release }: Pick<Paper, "release">): boolean =>
  release.state === "released" || release.state === "sent";

const newestFirst = (a: Paper, b: Paper): number =>
  b.release.version - a.release.version;

/** The version that counts: the newest one that is released. */
export const releasedPaper = <P extends Paper>(
  papers: readonly P[],
  kind: PaperKind
): P | null =>
  [...papers]
    .filter((paper) => paper.kind === kind && isOut(paper))
    .sort(newestFirst)[0] ?? null;

export const draftPaper = <P extends Paper>(
  papers: readonly P[],
  kind: PaperKind
): P | null =>
  papers.find(
    (paper) => paper.kind === kind && paper.release.state === "draft"
  ) ?? null;

/** May this side open the paper? */
export function mayReadPaper(
  role: OrderRole,
  paper: Paper,
  papers: readonly Paper[]
): boolean {
  if (role === "office") return true;
  return (
    role === "crew" && releasedPaper(papers, paper.kind)?._id === paper._id
  );
}

export interface PaperOverview {
  kind: PaperKind;
  draft: { _id: string; version: number; openQuestions: number } | null;
  released: { _id: string; version: number; at: Date | string | null } | null;
}

/** One line per kind; Monteure do not learn of drafts. */
export const paperOverview = (
  role: OrderRole,
  papers: readonly Paper[]
): PaperOverview[] =>
  PAPER_KIND_KEYS.map((kind) => {
    const draft = role === "office" ? draftPaper(papers, kind) : null;
    const released = releasedPaper(papers, kind);
    return {
      kind,
      draft: draft && {
        _id: draft._id,
        version: draft.release.version,
        openQuestions: draft.questions.length,
      },
      released: released && {
        _id: released._id,
        version: released.release.version,
        at: released.release.released?.at ?? null,
      },
    };
  });
