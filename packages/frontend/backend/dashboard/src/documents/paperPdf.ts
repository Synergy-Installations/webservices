/** Papers and the cover of the Abschlussmappe as PDFs. Server only. */
import { ownBlocks, ownText } from "../builder/ownText";
import type { StoredFile } from "../auth/submitInput";
import { companyPdf } from "../pdf/companyPdf";
import { formatDay, todayInVienna } from "../platform/inputs";
import { RELEASE_STATE_LABELS } from "../platform/release";
import { storeSubmitFile } from "../storage/storedFiles";
import type { HandoverFolder, HandoverGroupView } from "./handover";
import { paperDefinition } from "./paperKinds";
import {
  handoverBody,
  PAPER_BLOCKS,
  paperBody,
  pdfFilename,
} from "./paperPage";
import { savePdf } from "./paperStore";
import type { Paper } from "./papers";
import { readPhotos } from "./photoData";

const dayOf = (at: Date | string): string =>
  formatDay(todayInVienna(new Date(at)));

/** The paper with letterhead; reads its photos from the storage. */
export async function paperPdf(paper: Paper, origin: string): Promise<Buffer> {
  const { label, landscape } = paperDefinition(paper.kind);
  const { state, version, released } = paper.release;
  return companyPdf({
    origin,
    title: label,
    landscape,
    facts: [
      ["Fassung", String(version)],
      released && state !== "withdrawn"
        ? ["Freigegeben am", dayOf(released.at)]
        : ["Stand", RELEASE_STATE_LABELS[state]],
    ],
    body: paperBody(
      paper,
      await readPhotos(paper.photos),
      await ownBlocks(PAPER_BLOCKS)
    ),
  });
}

/**
 * The PDF of a paper. A released one is stored with the files of the Anfrage
 * the first time, so that it stays as it was and opens at once; if storing
 * fails, the PDF still opens.
 */
export async function openPaperPdf(
  submitId: string,
  paper: Paper,
  origin: string
): Promise<{ file: StoredFile } | { bytes: Buffer }> {
  if (paper.pdf) return { file: paper.pdf };
  const bytes = await paperPdf(paper, origin);
  if (paper.release.state !== "released") return { bytes };
  try {
    const file = await storeSubmitFile({
      submitId,
      filename: pdfFilename(
        paperDefinition(paper.kind).label,
        paper.release.version
      ),
      contentType: "application/pdf",
      bytes,
    });
    await savePdf(submitId, paper._id, file);
    return { file };
  } catch (error) {
    console.error("PAPER_PDF_NOT_STORED", error);
    return { bytes };
  }
}

export const handoverPdf = async (input: {
  groups: readonly HandoverGroupView[];
  release: HandoverFolder["release"];
  project: { title: string; customerName: string; address: string };
  origin: string;
}): Promise<Buffer> => {
  const { groups, release, project, origin } = input;
  return companyPdf({
    origin,
    title: "Abschlussmappe",
    recipient: [project.customerName, ...project.address.split(/\r?\n/)],
    facts: [
      ["Projekt", project.title],
      release.released
        ? ["Übergeben am", dayOf(release.released.at)]
        : ["Stand", RELEASE_STATE_LABELS[release.state]],
    ],
    body: handoverBody(groups, {
      text: await ownText("handoverIntro"),
      project: project.title,
      customer: project.customerName,
    }),
  });
};
