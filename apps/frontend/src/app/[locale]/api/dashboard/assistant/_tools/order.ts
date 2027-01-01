import { z } from "zod";
import { comparisonTotals } from "@com.synergy/frontend-backend-dashboard/closing/comparison";
import {
  INVOICE_KINDS,
  type Invoice,
  invoiceTotals,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  isPaperKind,
  PAPER_KIND_KEYS,
  type PaperKind,
  paperDefinition,
} from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import type { PaperOverview } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import type { MaterialService } from "@com.synergy/frontend-backend-dashboard/material/serviceMaterial";
import { MATERIAL_STATES } from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import {
  OFFER_GROUPS,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import type { CustomerOffer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import {
  lineNet,
  marginOf,
  type OfferLine,
  offerTotals,
  type ServicePart,
  serviceParts,
} from "@com.synergy/frontend-backend-dashboard/offers/lines";
import {
  ATTENTION,
  type Offer,
  OFFER_STATUS,
  offerStatus,
  releaseProblems,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import type { OfferSummary } from "@com.synergy/frontend-backend-dashboard/offers/offerSummary";
import {
  extraHours,
  type ExtraService,
  extraStateLabel,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import {
  hoursLabel,
  personHours,
  roundHours,
  type WorkTimeInput,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  formatCents,
  type Totals,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { RELEASE_STATE_LABELS } from "@com.synergy/frontend-backend-dashboard/platform/release";
import {
  compact,
  dayLabel,
  linkTo,
  momentLabel,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { readTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { GET as offerListRoute } from "../../offers/route";
import { GET as closingRoute } from "../../submits/[id]/closing/route";
import { GET as handoverRoute } from "../../submits/[id]/handover/route";
import { GET as invoicesRoute } from "../../submits/[id]/invoices/route";
import { GET as materialRoute } from "../../submits/[id]/material/route";
import { GET as offersRoute } from "../../submits/[id]/offers/route";
import { GET as paperRoute } from "../../submits/[id]/papers/[paperId]/route";
import { GET as papersRoute } from "../../submits/[id]/papers/route";
import { GET as workRoute } from "../../submits/[id]/work/route";
import { ifAllowed, readRoute, submitOf, type ToolContext } from "../_context";
import { anfrage, id } from "./_inputs";

/** One of the routes below an Anfrage. */
export const readPart = <T = any>(
  context: ToolContext,
  handler: Parameters<typeof readRoute>[1],
  submitId: string,
  part: string,
  params: Record<string, string> = {}
) =>
  readRoute<T>(context, handler, {
    path: `submits/${submitId}/${part}`,
    params: { id: submitId, ...params },
  });

const totalsView = ({ netCents, grossCents }: Totals) => ({
  netto: formatCents(netCents),
  brutto: formatCents(grossCents),
});

const amount = (quantity: number, unit: keyof typeof UNITS): string =>
  `${quantity.toLocaleString("de-AT")} ${UNITS[unit]}`;

/** Which service a line belongs to; null in an offer for only one. */
const partNames =
  (parts: readonly ServicePart[]) =>
  (key: string | undefined): string | null =>
    (parts.find((part) => part.key === key) ?? parts.find(({ key }) => !key))
      ?.name ?? null;
const partsView = (parts: readonly ServicePart[]) =>
  parts.map(({ name, netCents }) => ({
    leistung: name,
    netto: formatCents(netCents),
  }));

function officeOffer(offer: Offer, withLines: boolean) {
  const { content } = offer;
  const parts = serviceParts(content.lines, content.services);
  const partOf = partNames(parts);
  const margin = marginOf(content.lines);
  return {
    angebot: offer._id,
    nummer: offer.number,
    fassung: offer.release.version,
    titel: content.title,
    stand: OFFER_STATUS[offerStatus(offer)],
    gueltigBis: dayLabel(content.validUntil),
    summe: totalsView(offerTotals(content.lines, content.tax)),
    jeLeistung: partsView(parts),
    deckungsbeitrag: {
      betrag: formatCents(margin.cents),
      prozent: margin.percent,
      zeilenOhneEinkaufspreis: margin.unknownLines || null,
    },
    antwortDesKunden: offer.answer && {
      angenommen: offer.answer.accepted,
      von: offer.answer.name,
      am: momentLabel(offer.answer.at),
      grund: offer.answer.reason,
    },
    ...(withLines
      ? {
          fehltFuerFreigabe:
            offer.release.state === "draft"
              ? Object.values(releaseProblems(content))
              : null,
          offeneFragen: content.openQuestions,
          interneNotiz: content.internalNote,
          texte: Object.fromEntries(
            Object.entries(content.texts).map(([key, text]) => [
              key,
              shorten(text, 800),
            ])
          ),
          zeilen: content.lines.map((line: OfferLine) => {
            const net = lineNet(line);
            return {
              leistung: partOf(line.service),
              teil: OFFER_GROUPS[line.group],
              was: [line.description, line.type].filter(Boolean).join(" – "),
              menge: amount(line.quantity, line.unit),
              preis:
                line.unitCents === null
                  ? "fehlt"
                  : `${formatCents(line.unitCents)} je Einheit`,
              netto: net === null ? null : formatCents(net),
              einkauf:
                line.purchaseCents === null
                  ? null
                  : formatCents(line.purchaseCents),
              wahlweise: line.optional || null,
            };
          }),
        }
      : {}),
  };
}

const customerOffer = ({ parts = [], ...offer }: CustomerOffer) => ({
  nummer: offer.number,
  titel: offer.title,
  stand: OFFER_STATUS[offer.status],
  gueltigBis: dayLabel(offer.validUntil),
  summe: totalsView(offer.totals),
  jeLeistung: partsView(parts),
  zeilen: offer.lines.map((line) => ({
    leistung: partNames(parts)(line.service),
    teil: OFFER_GROUPS[line.group],
    was: [line.description, line.type].filter(Boolean).join(" – "),
    menge: amount(line.quantity, line.unit),
    netto: formatCents(line.netCents),
    wahlweise: line.optional || null,
  })),
  texte: Object.values(offer.texts).filter(Boolean).join("\n\n"),
  antwort: offer.answer && {
    angenommen: offer.answer.accepted,
    am: momentLabel(offer.answer.at),
  },
  kannOnlineAntworten: offer.canAnswer,
});

export const readOffers = readTool({
  name: "angebote_lesen",
  description:
    "Angebote einer Anfrage mit Stand, Gültigkeit und Summen. Mit `angebot` alle Zeilen und was noch fehlt. Mit `alle_anfragen` die Liste aller Angebote im Haus (nur Büro), zum Beispiel für „Welche Angebote sind offen?“.",
  input: z.object({
    anfrage,
    angebot: id("Kennung eines Angebots, für alle Zeilen").optional(),
    alle_anfragen: z.boolean().optional(),
  }),
  status: "Liest Angebote …",
  async run({ anfrage: named, angebot, alle_anfragen }, context: ToolContext) {
    if (alle_anfragen && !named) {
      const offers = await readRoute<OfferSummary[]>(context, offerListRoute, {
        path: "offers",
      });
      return {
        data: compact({
          anzahl: offers.length,
          angebote: offers.slice(0, 80).map((offer) => ({
            anfrage: offer.submitId,
            projekt: offer.project,
            angebot: offer._id,
            nummer: offer.number,
            stand: OFFER_STATUS[offer.status],
            summe: totalsView(offer.totals),
            gueltigBis: dayLabel(offer.validUntil),
            achtung: offer.attention.map((key) => ATTENTION[key]),
            geaendert: momentLabel(offer.updatedAt),
            link: linkTo.submit(offer.submitId, "angebot"),
          })),
          link: "/dashboard/angebote",
        }),
      };
    }
    const submitId = submitOf(context, named);
    const answer = await readPart(context, offersRoute, submitId, "offers");
    const link = linkTo.submit(submitId, "angebot");
    if (answer.view === "customer") {
      return {
        data: compact({
          angebote: answer.offers.map(customerOffer),
          zurueckgezogen: answer.gone.length || null,
          hinweis: answer.offers.length ? "" : "Es gibt noch kein Angebot.",
          link,
        }),
      };
    }
    const offers: Offer[] = answer.offers;
    return {
      data: compact({
        anfrage: submitId,
        angebote: offers
          .filter((offer) => !angebot || offer._id === angebot)
          .map((offer) => officeOffer(offer, !!angebot || offers.length === 1)),
        hinweis: offers.length ? "" : "Es gibt noch kein Angebot.",
        link,
      }),
    };
  },
});

export const readMaterial = readTool({
  name: "material_lesen",
  description:
    "Die Materialliste einer Anfrage: was gebraucht wird, Menge und Stand (offen, bestellt, geliefert, im Lager, verbaut), Händler. Ohne Preise. Bei mehreren Leistungen steht dabei, wofür; `ueblich` nennt, was eine Leistung sonst braucht und noch fehlt (mit material_eintragen eintragen, die Menge vorher erfragen).",
  input: z.object({ anfrage }),
  status: "Liest das Material …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const {
      lines,
      fromOffer,
      services = [],
    } = await readPart(context, materialRoute, submitId, "material");
    const states = Object.entries(MATERIAL_STATES).map(([state, label]) => [
      label,
      lines.filter((line: any) => line.state === state).length || null,
    ]);
    return {
      data: compact({
        anfrage: submitId,
        anzahl: lines.length,
        nachStand: Object.fromEntries(states),
        zeilen: lines.map((line: any) => ({
          kennung: line._id,
          was: line.name,
          menge: amount(line.quantity, line.unit),
          leistung: services.find(
            (service: MaterialService) => service.key === line.service
          )?.name,
          stand: MATERIAL_STATES[line.state as keyof typeof MATERIAL_STATES],
          haendler: line.dealer,
          notiz: line.note,
          verbaut: line.installed,
        })),
        nochNichtAusDemAngebotUebernommen: fromOffer || null,
        leistungen: services.map((service: MaterialService) => ({
          leistung: service.name,
          // Only who writes the list gets them.
          ueblich: service.usual
            ?.filter(
              ({ name }) => !lines.some((line: any) => line.name === name)
            )
            .map(({ name, quantity, unit }) =>
              quantity === null ? name : `${name}, ${amount(quantity, unit)}`
            ),
        })),
        link: linkTo.submit(submitId, "material"),
      }),
    };
  },
});

export const readWork = readTool({
  name: "arbeit_lesen",
  description:
    "Was auf der Baustelle geleistet wurde: Arbeitszeiten, Stunden zusammen, Fahrten und Zusatzleistungen mit ihrem Stand.",
  input: z.object({ anfrage }),
  status: "Liest Stunden und Zusatzleistungen …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const { times, services } = await readPart<{
      times: (WorkTimeInput & {
        _id: string;
        createdByName?: string | null;
      })[];
      services: (ExtraService & {
        _id: string;
        createdByName?: string | null;
      })[];
    }>(context, workRoute, submitId, "work");
    const hours = (values: number[]) =>
      hoursLabel(roundHours(values.reduce((sum, value) => sum + value, 0)));
    return {
      data: compact({
        anfrage: submitId,
        stundenZusammen: times.length ? hours(times.map(personHours)) : null,
        kmZusammen: times.reduce((sum, { km }) => sum + km, 0) || null,
        arbeitszeiten: times.slice(0, 80).map((time) => ({
          kennung: time._id,
          tag: dayLabel(time.day),
          von: time.from,
          bis: time.to,
          pauseMinuten: time.breakMinutes || null,
          personen: time.persons,
          namen: time.names,
          stunden: hoursLabel(personHours(time)),
          km: time.km || null,
          notiz: time.note,
          eingetragenVon: time.createdByName,
        })),
        zusatzleistungen: services.slice(0, 80).map((service) => ({
          kennung: service._id,
          tag: dayLabel(service.day),
          was: service.what,
          stunden: hoursLabel(extraHours(service)),
          material: service.material,
          km: service.km || null,
          stand: extraStateLabel(service),
          grund: service.reason,
          preisNetto: service.price ? formatCents(service.price.cents) : null,
          von: service.performedBy,
        })),
        link: linkTo.submit(submitId, "vor-ort"),
      }),
    };
  },
});

export const readPapersTool = readTool({
  name: "unterlagen_lesen",
  description:
    "Unterlagen für die Baustelle (Arbeitsanweisung, Montageplan, Checklisten, Dokumentation …): welche es gibt und ob sie freigegeben sind. Mit `unterlage` der Inhalt.",
  input: z.object({
    anfrage,
    unterlage: id("Kennung einer Unterlage, für den Inhalt").optional(),
  }),
  status: "Liest die Unterlagen …",
  async run({ anfrage: named, unterlage }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const link = linkTo.submit(submitId, "unterlagen");
    if (unterlage) {
      const paper = await readPart(
        context,
        paperRoute,
        submitId,
        `papers/${unterlage}`,
        { paperId: unterlage }
      );
      const kind: PaperKind = isPaperKind(paper.kind)
        ? paper.kind
        : PAPER_KIND_KEYS[0];
      const values = isObject(paper.values) ? paper.values : {};
      return {
        data: compact({
          titel: paperDefinition(kind).label,
          fassung: paper.version,
          stand:
            RELEASE_STATE_LABELS[
              paper.state as keyof typeof RELEASE_STATE_LABELS
            ],
          offeneFragen: paper.questions,
          inhalt: paperDefinition(kind, paper.services).sections.map(
            (section) => ({
              teil: section.title,
              ...Object.fromEntries(
                section.fields.map((field) => [field.label, values[field.key]])
              ),
            })
          ),
          fotos: paper.photos?.length || null,
          link,
        }),
      };
    }
    const { papers } = await readPart<{ papers: PaperOverview[] }>(
      context,
      papersRoute,
      submitId,
      "papers"
    );
    return {
      data: compact({
        anfrage: submitId,
        unterlagen: papers.map(({ kind, draft, released }) => ({
          art: kind,
          titel: paperDefinition(kind).label,
          freigegeben: released && {
            unterlage: released._id,
            fassung: released.version,
            am: momentLabel(released.at),
          },
          entwurf: draft && {
            unterlage: draft._id,
            offeneFragen: draft.openQuestions || null,
          },
          hinweis: !draft && !released ? "gibt es noch nicht" : null,
        })),
        link,
      }),
    };
  },
});

const invoiceView = (invoice: Invoice) => ({
  nummer: invoice.number ?? "Entwurf",
  art: INVOICE_KINDS[invoice.content.kind],
  stand: invoice.cancelledBy
    ? `storniert mit ${invoice.cancelledBy.number}`
    : RELEASE_STATE_LABELS[invoice.release.state],
  datum: dayLabel(invoice.issuedOn),
  zuZahlen: totalsView(invoiceTotals(invoice.content).due),
});

export const readClosing = readTool({
  name: "abschluss_lesen",
  description:
    "Wie weit der Abschluss ist: was noch fehlt, die Abschlussmappe für den Kunden und, soweit diese Person Preise sieht, der Vergleich mit dem Angebot, die Nachkalkulation und die Rechnungen. Beim Kunden nur die Abschlussmappe.",
  input: z.object({ anfrage }),
  status: "Liest den Abschluss …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const isOffice = context.role === "office";
    // Whoever may see none of it hears so from the folder.
    const [folder, closing, invoices] = await Promise.all([
      isOffice
        ? ifAllowed(readPart(context, handoverRoute, submitId, "handover"))
        : readPart(context, handoverRoute, submitId, "handover"),
      isOffice ? readPart(context, closingRoute, submitId, "closing") : null,
      isOffice
        ? ifAllowed(readPart(context, invoicesRoute, submitId, "invoices"))
        : null,
    ]);
    const prices = closing?.prices;
    return {
      data: compact({
        anfrage: submitId,
        abgeschlossen: closing?.isClosed,
        punkte: closing?.checks.map((check: any) => ({
          was: check.label,
          erledigt: check.isDone,
          stand: check.text,
          link: linkTo.submit(submitId, check.path.replace(/^\//, "")),
        })),
        abschlussmappe: folder && {
          fuerDenKundenSichtbar: folder.isShared,
          gruppen: folder.groups.map((group: any) => ({
            gruppe: group.label,
            dateien: group.files.map((file: any) => file.name),
            fehlt: group.isMissing || null,
          })),
          link: linkTo.submit(submitId, "unterlagen"),
        },
        vergleichMitAngebot: prices && comparisonView(prices),
        rechnungen: invoices?.invoices.map(invoiceView),
        link: isOffice ? linkTo.submit(submitId, "abschluss") : null,
      }),
    };
  },
});

function comparisonView({ offer, rows, calculation }: any) {
  const totals = comparisonTotals(rows);
  return {
    angebot: offer?.name,
    lautAngebotNetto: formatCents(totals.offeredCents),
    verrechenbarNetto: formatCents(totals.billedCents),
    abweichungenNochOffen: totals.undecided,
    zeilenOhnePreis: totals.withoutPrice || null,
    nachkalkulation: calculation && {
      kostenGeplant: formatCents(calculation.plannedCents),
      kostenBisher: formatCents(calculation.costCents),
      bleibt: formatCents(calculation.restCents),
      bleibtProzent: calculation.restPercent,
      fehltNoch: calculation.missing,
      kosten: calculation.rows.map((row: any) => ({
        was: row.label,
        geplant:
          row.plannedCents === null ? null : formatCents(row.plannedCents),
        bisher: row.actualCents === null ? null : formatCents(row.actualCents),
      })),
    },
  };
}
