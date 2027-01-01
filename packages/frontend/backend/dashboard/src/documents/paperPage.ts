/** What stands on the papers and on the cover of the Abschlussmappe — pure. */
import { ownBlock, type OwnBlocks } from "../builder/textBlocks";
import type { OwnText } from "../helper/api/email/mailLayout";
import { Html, lines, markup } from "../pdf/html";
import { photos as photoGrid, table } from "../pdf/layout";
import type { HandoverGroupView } from "./handover";
import { paperDefinition, PaperField, PaperSection } from "./paperKinds";
import type { Paper } from "./papers";
import type { PhotoData } from "./photoData";

function fieldBody(field: PaperField, value: string): Html {
  if (field.kind !== "list") return markup`<p>${lines(value)}</p>`;
  const entries = value
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return markup`<ul>${entries.map((entry) => markup`<li>${entry}</li>`)}</ul>`;
}

/** Short facts as a table; a text on its own needs no second heading. */
function sectionBody(
  { title, fields }: PaperSection,
  values: Record<string, string>
): Html[] {
  const filled = fields.filter(({ key }) => values[key]);
  const isFact = ({ kind }: PaperField) => kind === "line";
  const facts = filled.filter(isFact);
  return [
    ...(facts.length
      ? [
          markup`<table class="facts" style="margin-bottom:3mm">${facts.map(
            ({ key, label }) =>
              markup`<tr><th>${label}</th><td style="text-align:left">${values[key]}</td></tr>`
          )}</table>`,
        ]
      : []),
    ...filled
      .filter((field) => !isFact(field))
      .map((field) => {
        const body = fieldBody(field, values[field.key]);
        return fields.length > 1 && field.label !== title
          ? markup`<div class="keep"><p class="small" style="margin-bottom:0.5mm">${field.label}</p>${body}</div>`
          : body;
      }),
  ];
}

/** „Einleitung“, „Schluss“ and „Fußnote“ of the company. */
export const PAPER_BLOCKS = [
  "paperIntro",
  "paperClosing",
  "paperFootnote",
] as const;

/** Everything below the title; empty sections are left out. Pure. */
export function paperBody(
  paper: Pick<Paper, "kind" | "values" | "services">,
  photos: readonly PhotoData[],
  own: OwnBlocks = {}
): Html {
  const { sections, closing, landscape, label } = paperDefinition(
    paper.kind,
    paper.services
  );
  const values = {
    "projekt.name": paper.values.project,
    "kunde.name": paper.values.customer,
    "unterlage.name": label,
  };
  let isFirst = true;
  const parts = sections.flatMap((section) => {
    const own = photos.filter((photo) => photo.section === section.key);
    const body = sectionBody(section, paper.values);
    if (!body.length && !own.length) return [];
    // In the overview every section with pictures is a page of its own.
    const startsPage = !!landscape && own.length > 0 && !isFirst;
    isFirst = false;
    return [
      markup`<section style="${startsPage ? "break-before:page" : ""}">
<h2>${section.title}</h2>
${body}
${own.length > 0 && photoGrid(own)}
</section>`,
    ];
  });
  return markup`${ownBlock(own.paperIntro, values)}${parts}${ownBlock(own.paperClosing, values)}${
    closing && markup`<p class="small" style="margin-top:7mm">${closing}</p>`
  }${ownBlock(own.paperFootnote, values, { small: true })}`;
}

/** Cover and table of contents of the Abschlussmappe. Pure. */
export const handoverBody = (
  groups: readonly HandoverGroupView[],
  own?: { text: OwnText | null; project: string; customer: string }
): Html =>
  markup`${
    own?.text
      ? ownBlock(own.text, {
          "projekt.name": own.project,
          "kunde.name": own.customer,
        })
      : markup`<p>Diese Mappe enthält die Unterlagen zu Ihrer Anlage. Die Dateien finden Sie nach der Anmeldung in Ihrer Anfrage unter „Unterlagen“.</p>`
  }${groups
    .filter(({ files }) => files.length > 0)
    .map(
      ({ label, files }) =>
        markup`<h2>${label}</h2>${table({
          columns: [{ label: "Nr.", width: "14mm" }, { label: "Datei" }],
          rows: files.map(({ name }, index) => [index + 1, name]),
        })}`
    )}`;

/** „arbeitsanweisung-fassung-2.pdf“ */
export const pdfFilename = (label: string, version: number): string =>
  `${label
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/[^a-z0-9]+/g, "-")}-fassung-${version}.pdf`;
