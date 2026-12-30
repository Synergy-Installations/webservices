/** Reads and stores papers and the Abschlussmappe. Server only. */
import type { StoredFile } from "../auth/submitInput";
import HandoverFolderModel, {
  HandoverFolderInterface,
} from "../db/models/handoverFolder";
import WorkDocument, { WorkDocumentInterface } from "../db/models/workDocument";
import type { HandoverFolder, HandoverItem } from "./handover";
import {
  Author,
  newDraft,
  nextVersion,
  onlyDraft,
  Release,
} from "../platform/release";
import type { PaperKind } from "./paperKinds";
import { draftPaper, Paper, releasedPaper } from "./papers";

const isDuplicate = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

const toPaper = (stored: WorkDocumentInterface): Paper => ({
  _id: String(stored._id),
  kind: stored.kind,
  values: stored.values ?? {},
  photos: stored.photos ?? [],
  questions: stored.questions ?? [],
  revision: stored.revision ?? 1,
  release: stored.release,
  pdf: stored.pdf ?? null,
});

/** Every version of every paper, the newest first. */
export async function readPapers(submitId: string): Promise<Paper[]> {
  const stored = await WorkDocument.find({ submitId })
    .sort({ kind: 1, "release.version": -1 })
    .lean<WorkDocumentInterface[]>();
  return stored.map(toPaper);
}

/**
 * The draft of this kind. If there is none: a new one with `values`, or the
 * next version of the released one, with its content.
 */
export async function openDraft(input: {
  submitId: string;
  kind: PaperKind;
  values: Record<string, string>;
  by: Author;
}): Promise<string> {
  const { submitId, kind, values, by } = input;
  const papers = await readPapers(submitId);
  const existing = draftPaper(papers, kind);
  if (existing) return existing._id;

  const versions = papers.filter((paper) => paper.kind === kind);
  const base = releasedPaper(papers, kind) ?? versions[0];
  let release: Release = newDraft(by);
  if (versions[0]) {
    const next = nextVersion(versions[0].release, by);
    if ("error" in next) throw new Error(next.error);
    release = next.release;
  }
  try {
    const created = await WorkDocument.create({
      submitId,
      kind,
      values: base?.values ?? values,
      photos: base?.photos ?? [],
      release,
    });
    return String(created._id);
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    // Somebody was faster by a moment.
    const draft = draftPaper(await readPapers(submitId), kind);
    if (!draft) throw error;
    return draft._id;
  }
}

/** False if somebody else changed or released the draft in between. */
export async function saveDraft(
  submitId: string,
  { _id, revision }: Pick<Paper, "_id" | "revision">,
  change: Partial<Pick<Paper, "values" | "photos" | "questions" | "release">>
): Promise<boolean> {
  const { matchedCount } = await WorkDocument.updateOne(
    { _id, submitId, revision, ...onlyDraft },
    { $set: change, $inc: { revision: 1 } },
    { runValidators: true }
  );
  return matchedCount > 0;
}

/** Back to the office: a released paper no longer counts. */
export async function saveWithdrawn(
  submitId: string,
  paper: Pick<Paper, "_id" | "revision">,
  release: Release
): Promise<boolean> {
  const { matchedCount } = await WorkDocument.updateOne(
    {
      _id: paper._id,
      submitId,
      revision: paper.revision,
      "release.state": { $in: ["released", "sent"] },
    },
    { $set: { release }, $inc: { revision: 1 } }
  );
  return matchedCount > 0;
}

/** Keeps the PDF of a released version; the first one stays. */
export async function savePdf(
  submitId: string,
  paperId: string,
  pdf: StoredFile
): Promise<void> {
  await WorkDocument.updateOne(
    { _id: paperId, submitId, "release.state": "released", pdf: null },
    { $set: { pdf } }
  );
}

export async function deleteDraft(
  submitId: string,
  paperId: string
): Promise<boolean> {
  const { deletedCount } = await WorkDocument.deleteOne({
    _id: paperId,
    submitId,
    ...onlyDraft,
  });
  return deletedCount > 0;
}

/** null: nobody started one yet. */
export async function readHandover(
  submitId: string
): Promise<HandoverFolder | null> {
  const stored = await HandoverFolderModel.findOne({
    submitId,
  }).lean<HandoverFolderInterface>();
  return (
    stored && {
      items: (stored.items ?? []).map(({ group, filePath }) => ({
        group,
        filePath,
      })),
      revision: stored.revision ?? 1,
      release: stored.release,
    }
  );
}

/**
 * Stores the folder if it is still as `before` says; null: there was none.
 * False if somebody else was faster.
 */
export async function saveHandover(
  submitId: string,
  before: HandoverFolder | null,
  next: { items: HandoverItem[]; release: Release }
): Promise<boolean> {
  if (!before) {
    try {
      await HandoverFolderModel.create({ submitId, ...next });
      return true;
    } catch (error) {
      if (isDuplicate(error)) return false;
      throw error;
    }
  }
  const { matchedCount } = await HandoverFolderModel.updateOne(
    { submitId, revision: before.revision },
    { $set: next, $inc: { revision: 1 } },
    { runValidators: true }
  );
  return matchedCount > 0;
}

/** For the closing of the project: what is still missing on paper. */
export async function paperSummary(submitId: string): Promise<{
  /** A released Arbeitsdokumentation. */
  isReportReleased: boolean;
  /** Drafts nobody released, by kind. */
  openDrafts: PaperKind[];
  /** The customer can see the Abschlussmappe. */
  isHandoverReleased: boolean;
}> {
  const [papers, handover] = await Promise.all([
    readPapers(submitId),
    readHandover(submitId),
  ]);
  return {
    isReportReleased: !!releasedPaper(papers, "workReport"),
    openDrafts: papers
      .filter((paper) => paper.release.state === "draft")
      .map((paper) => paper.kind),
    isHandoverReleased: handover?.release.state === "released",
  };
}
