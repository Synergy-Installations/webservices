/** Papers and the cover of the Abschlussmappe as PDFs. Server only. */
import { companyPdf } from "../pdf/companyPdf";
import { formatDay, todayInVienna } from "../platform/inputs";
import { RELEASE_STATE_LABELS } from "../platform/release";
import type { HandoverFolder, HandoverGroupView } from "./handover";
import { paperDefinition } from "./paperKinds";
import { handoverBody, paperBody } from "./paperPage";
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
      released
        ? ["Freigegeben am", dayOf(released.at)]
        : ["Stand", RELEASE_STATE_LABELS[state]],
    ],
    body: paperBody(paper, await readPhotos(paper.photos)),
  });
}

export const handoverPdf = (input: {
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
    body: handoverBody(groups),
  });
};
