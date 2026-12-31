/** What stands on a signed paper. Pure. */
import { type Html, lines, markup } from "../pdf/html";
import { photos as photoGrid } from "../pdf/layout";
import { formatDay, todayInVienna } from "../platform/inputs";
import { pdfFilename } from "./paperPage";
import {
  SIGNATURE_HINT,
  SIGNATURE_SIDES,
  signaturePicture,
  type SignedDocument,
  type SignedPart,
} from "./signatures";

const CLOCK = new Intl.DateTimeFormat("de-AT", {
  timeZone: "Europe/Vienna",
  hour: "2-digit",
  minute: "2-digit",
});

/** „31.12.2026, 14:05 Uhr“ */
export const momentText = (at: Date | string): string =>
  `${formatDay(todayInVienna(new Date(at)))}, ${CLOCK.format(new Date(at))} Uhr`;

/** A photo of the paper; null: it cannot be printed. */
export type Picture = { name: string; dataUri: string | null };

const partBody = (
  { title, text }: SignedPart,
  pictures: readonly Picture[] = []
): Html => {
  const printed = pictures.flatMap(({ dataUri }) =>
    dataUri ? [{ dataUri }] : []
  );
  const others = pictures.filter(({ dataUri }) => !dataUri);
  return markup`<section>
<h2>${title}</h2>
<p>${lines(text)}</p>
${printed.length > 0 && photoGrid(printed)}
${others.map(
  ({ name }) =>
    markup`<p class="small">Foto „${name}“: im Dashboard zu sehen.</p>`
)}
</section>`;
};

/** Everything below the title. `pictures`: per part. Pure. */
export function signedBody(
  signed: Pick<
    SignedDocument,
    "content" | "signatures" | "place" | "signedAt" | "hash"
  >,
  pictures: readonly (readonly Picture[])[] = []
): Html {
  const { content, signatures, place, signedAt, hash } = signed;
  return markup`${content.parts.map((part, index) =>
    partBody(part, pictures[index])
  )}
<div class="keep" style="margin-top:9mm">
<p>${lines(content.statement)}</p>
<div style="display:flex;gap:10mm;margin-top:4mm">${signatures.map(
    ({ side, name, strokes }) => markup`<div style="flex:1">
<img src="${signaturePicture(strokes)}" alt="" style="display:block;height:26mm;width:100%;object-fit:contain;object-position:left bottom">
<div style="border-top:0.2mm solid #1f2937;padding-top:1mm">${name}</div>
<div class="small">${SIGNATURE_SIDES[side]}</div>
</div>`
  )}</div>
<p style="margin-top:4mm">${place}, ${momentText(signedAt)}</p>
<p class="small" style="margin-top:5mm">${SIGNATURE_HINT}</p>
<p class="small" style="word-break:break-all">Prüfsumme (SHA-256): ${hash}</p>
</div>`;
}

/** „abnahmeprotokoll-vom-31-12-2026.pdf“ */
export const signedFilename = ({
  content,
}: Pick<SignedDocument, "content">): string =>
  pdfFilename(content.title, 1).replace(/-fassung-1\.pdf$/, ".pdf");
