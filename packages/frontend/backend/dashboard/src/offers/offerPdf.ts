/**
 * An offer on paper: the same facts as in the dashboard, made from what the
 * customer may see (customerView.ts). Pure; companyPdf adds letterhead and
 * footer.
 */
import { ownBlock, type OwnBlocks } from "../builder/textBlocks";
import { OFFER_GROUPS, OfferGroup, UNITS } from "../material/groups";
import type { CompanyPdfInput } from "../pdf/companyPdf";
import { Html, lines, markup } from "../pdf/html";
import { table, TableColumn } from "../pdf/layout";
import { formatDay } from "../platform/inputs";
import { formatCents, Tax } from "../platform/money";
import type { CustomerLine, CustomerOffer } from "./customerView";
import { OFFER_KINDS, OFFER_TEXTS } from "./offer";

export const formatQuantity = (quantity: number): string =>
  quantity.toLocaleString("de-AT", {
    maximumFractionDigits: 3,
    useGrouping: false,
  });

export const taxLabel = (tax: Tax): string => `Umsatzsteuer ${tax.rate} %`;

/** „Unverbindlicher Richtwert, ± 15 %“ */
export const kindNote = ({
  kind,
  tolerancePercent,
}: Pick<CustomerOffer, "kind" | "tolerancePercent">): string =>
  kind === "estimate"
    ? `Das ist ein unverbindlicher Richtwert, ± ${tolerancePercent ?? 0} %. Den genauen Preis nennen wir Ihnen mit dem Detailangebot.`
    : "";

export const offerFilename = ({
  number,
  version,
}: Pick<CustomerOffer, "number" | "version">): string =>
  `Angebot ${number ?? "Entwurf"}${version > 1 ? ` Fassung ${version}` : ""}.pdf`;

const COLUMNS: TableColumn[] = [
  { label: "Pos.", width: "10mm" },
  { label: "Bezeichnung" },
  { label: "Menge", align: "right", width: "16mm" },
  { label: "Einheit", width: "18mm" },
  { label: "Einzelpreis", align: "right", width: "26mm" },
  { label: "Netto", align: "right", width: "28mm" },
];

const rowOf = (line: CustomerLine, position: number) => [
  position,
  markup`${line.description}${line.type && markup`<div class="small">${line.type}</div>`}`,
  formatQuantity(line.quantity),
  UNITS[line.unit],
  formatCents(line.unitCents),
  formatCents(line.netCents),
];

const section = (heading: string, text: string): Html | null =>
  text.trim() ? markup`<h2>${heading}</h2><p>${lines(text)}</p>` : null;

/** „Schluss“ and „Fußnote“ of the company. */
export const OFFER_BLOCKS = ["offerClosing", "offerFootnote"] as const;

export function offerDocument(
  offer: CustomerOffer,
  own: OwnBlocks = {}
): Omit<CompanyPdfInput, "origin"> {
  const { texts, totals, tax } = offer;
  const counted = offer.lines.filter((line) => !line.optional);
  const optional = offer.lines.filter((line) => line.optional);
  let position = 0;
  // With several services: a heading, a list and a sum for each.
  const parts = offer.parts?.map(
    ({ key, name, netCents }) =>
      markup`<h2>${name}</h2>${table({
        columns: COLUMNS,
        rows: counted
          .filter((line) => line.service === key)
          .map((line) => rowOf(line, ++position)),
        sums: [[`Summe ${name}`, formatCents(netCents)]],
      })}`
  );
  const groups =
    parts ??
    (Object.keys(OFFER_GROUPS) as OfferGroup[]).flatMap((group) => {
      const own = counted.filter((line) => line.group === group);
      const sum = offer.groups.find((entry) => entry.group === group);
      if (!own.length || !sum) return [];
      return [
        markup`<h2>${OFFER_GROUPS[group]}</h2>${table({
          columns: COLUMNS,
          rows: own.map((line) => rowOf(line, ++position)),
          sums: [[`Summe ${OFFER_GROUPS[group]}`, formatCents(sum.netCents)]],
        })}`,
      ];
    });
  const note = kindNote(offer);
  const values = {
    "kunde.name": offer.recipient.split("\n")[0],
    "angebot.nummer": offer.number,
    "angebot.titel": offer.title,
    "angebot.gueltig": formatDay(offer.validUntil),
  };
  return {
    title: `${OFFER_KINDS[offer.kind]}${offer.number ? ` ${offer.number}` : " (Entwurf)"}`,
    recipient: offer.recipient.split("\n"),
    facts: [
      ["Nummer", offer.number ?? "Entwurf"],
      ...(offer.version > 1
        ? [["Fassung", String(offer.version)] as const]
        : []),
      ...(offer.date ? [["Datum", formatDay(offer.date)] as const] : []),
      ["Gültig bis", formatDay(offer.validUntil)],
    ],
    body: markup`<p><strong>${offer.title}</strong></p>
${texts.intro && markup`<p>${lines(texts.intro)}</p>`}
${groups}
<div class="keep">${table({
      columns: [
        { label: "Zusammenfassung" },
        { label: "", align: "right", width: "36mm" },
      ],
      rows: offer.parts
        ? offer.parts.map(({ name, netCents }) => [name, formatCents(netCents)])
        : offer.groups.map(({ group, netCents }) => [
            OFFER_GROUPS[group],
            formatCents(netCents),
          ]),
      sums: [
        ["Netto", formatCents(totals.netCents)],
        [taxLabel(tax), formatCents(totals.taxCents)],
        ["Gesamt", formatCents(totals.grossCents)],
      ],
    })}
${tax.rate === 0 && markup`<p>${tax.reason}</p>`}
${note && markup`<p>${note}</p>`}</div>
${
  optional.length > 0 &&
  markup`<h2>Auf Wunsch dazu</h2><p class="small">Nicht in der Summe enthalten. Preise netto.</p>${table(
    { columns: COLUMNS, rows: optional.map((line) => rowOf(line, ++position)) }
  )}`
}
${section(OFFER_TEXTS.service.label, texts.service)}
${section(OFFER_TEXTS.excluded.label, texts.excluded)}
${section(OFFER_TEXTS.assumptions.label, texts.assumptions)}
${section(OFFER_TEXTS.payment.label, texts.payment)}${ownBlock(own.offerClosing, values)}${ownBlock(own.offerFootnote, values, { small: true })}`,
  };
}
