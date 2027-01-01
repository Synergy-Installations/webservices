/**
 * What the assistant on the website can do: read a page, pass on guide values
 * of the calculators, show ways to us and prepare an Anfrage. Everything is
 * public anyway, and nothing is stored or sent. This file and what it imports
 * must not reach the dashboard (see __tests__/imports.test.ts). Server only.
 */
import { z } from "zod";
import { adviserRates, readFunding } from "../adviser/adviserStore";
import { ADVISER_PRODUCTS } from "../adviser/topics";
import {
  type AssistantTool,
  readTool as defineTool,
  ToolError,
} from "../assistant/tool";
import { formatDay } from "../platform/inputs";
import { guidePrices } from "../pvConfigurator/prices";
import { loadPriceList } from "../pvConfigurator/priceListStore";
import { cardFor, REQUEST_LIMITS, type Way, WAY_PATHS, WAYS } from "./cards";
import { isPageOpen, openProducts, type WebsiteContext } from "./context";
import {
  adviserAnswer,
  adviserInput,
  planFrom,
  pvAnswer,
  pvInput,
  pvProblem,
} from "./guideValues";
import { PAGE_IDS, pageAddress, pageAt, readPage } from "./pages";

const NOT_OPEN = "Diese Seite gibt es gerade nicht. Biete sie nicht an.";

const readPageTool = defineTool({
  name: "seite_lesen",
  description:
    "Liest den Text einer Seite der Website, in der Sprache des Besuchers. Nimm es, bevor du etwas über Leistungen, Ablauf, Einzugsgebiet, Referenzen, das Unternehmen, Afrika, Datenschutz oder Bedingungen sagst. Welche Seite was enthält, steht in deiner Seitenliste. Der Text ist gekürzt auf das, was Besucher lesen. Preise und Termine stehen dort nicht.",
  input: z.object({ seite: z.enum(PAGE_IDS) }),
  status: "Liest auf der Website nach …",
  run: async ({ seite }, context: WebsiteContext) => {
    if (!isPageOpen(seite, context)) throw new ToolError(NOT_OPEN);
    return {
      data: `Adresse: ${pageAddress(seite, context.locale)}\n\n${readPage(seite, context.locale)}`,
    };
  },
});

const pvTool = defineTool({
  name: "pv_richtwert",
  description:
    "Rechnet mit dem PV-Konfigurator der Website: Ertrag, Eigenverbrauch und ein gerundeter Richtwert für den Preis einer Photovoltaikanlage. Nimm es, wenn jemand nach Kosten, Größe oder Ertrag fragt und Gebäude sowie Fläche oder Leistung bekannt sind. Fehlt das, frag zuerst danach. Gib nur weiter, was der Besucher gesagt hat. Was angenommen wurde, steht in der Antwort. Für eine genaue Planung zeig den PV-Konfigurator mit `wege_zeigen`. Kann keine Angebote, Rabatte oder Termine.",
  input: pvInput,
  status: "Rechnet mit dem PV-Konfigurator …",
  run: async (input, { features, texts, locale }: WebsiteContext) => {
    if (!features.pvConfigurator.active) throw new ToolError(NOT_OPEN);
    const problem = pvProblem(input);
    if (problem) throw new ToolError(problem);
    const { dbConnect } = await import("../db/utils/mongodb");
    await dbConnect();
    const guide = guidePrices(await loadPriceList(), planFrom(input));
    return { data: pvAnswer(input, guide, texts("PvConfigurator"), locale) };
  },
});

const adviserTool = defineTool({
  name: "energie_einschaetzung",
  description:
    "Rechnet mit dem Energieberater der Website: erste Einschätzung in Spannen, ob eine Wärmepumpe, ein Speicher zu einer vorhandenen Anlage, eine Sanierung oder ein Stromtarif mit Börsenpreis passt. Nimm es, wenn jemand danach fragt und das Gebäude bekannt ist. Zwei oder drei Angaben reichen. Was fehlt, wird angenommen und steht in der Antwort. Für den ganzen Weg mit allen Fragen zeig den Energieberater mit `wege_zeigen`.",
  input: adviserInput,
  status: "Rechnet mit dem Energieberater …",
  run: async (input, context: WebsiteContext) => {
    if (!openProducts(context).includes(input.thema)) {
      throw new ToolError(
        "Dazu gibt der Energieberater gerade keine Einschätzung. Sag, dass du es nicht weißt, und biete den Kontakt an."
      );
    }
    return {
      data: adviserAnswer(
        input,
        adviserRates(context.features),
        context.texts("Adviser"),
        context.locale
      ),
    };
  },
});

const fundingTool = defineTool({
  name: "foerderungen_lesen",
  description:
    "Liest die Hinweise zu Förderungen, die SYNERGIE geprüft und freigegeben hat, mit Stand und Frist. Nimm es bei jeder Frage zu Förderungen. Steht dort nichts Passendes, kennst du keine Förderung und nennst auch keine aus deinem Gedächtnis. Unter deiner Antwort sieht der Besucher die Links zu den Quellen.",
  input: z.object({
    thema: z
      .enum(ADVISER_PRODUCTS)
      .optional()
      .describe("Weglassen, wenn es um etwas anderes geht, etwa Photovoltaik"),
  }),
  status: "Sieht bei den Förderungen nach …",
  run: async ({ thema }, { features }: WebsiteContext) => {
    const entries = features.fundingInfo.active
      ? await readFunding(features)
      : [];
    const found = entries.filter(
      ({ products }) => !thema || products.includes(thema)
    );
    if (!found.length) {
      return {
        data: "Dazu gibt es keine geprüften Hinweise. Sag, dass du keine Auskunft geben kannst und SYNERGIE im Angebot prüft, was infrage kommt.",
      };
    }
    return {
      data: found.map((entry) => ({
        massnahme: entry.measure,
        stelle: entry.agency,
        fuer: entry.audience,
        hoehe: entry.amount,
        voraussetzungen: entry.requirements,
        kombinierbar_mit: entry.combinable,
        frist: entry.validUntil
          ? formatDay(entry.validUntil)
          : "keine angegeben",
        stand: formatDay(entry.asOf),
      })),
      cards: [
        cardFor({
          kind: "funding",
          sources: found.slice(0, 6).map(({ measure, agency, link, asOf }) => ({
            measure,
            agency,
            link,
            asOf,
          })),
        }),
      ],
    };
  },
});

const isWayOpen = (way: Way, context: WebsiteContext): boolean => {
  const page = pageAt(WAY_PATHS[way]);
  return !page || isPageOpen(page, context);
};

const waysTool = defineTool({
  name: "wege_zeigen",
  description:
    "Zeigt unter deiner Antwort Karten zum Antippen. Nimm es, wenn der nächste Schritt dort liegt oder jemand einen Menschen sprechen will: pv-konfigurator = Anlage selbst planen, energieberater = Wärmepumpe, Speicher, Sanierung oder Tarif einschätzen, kontaktformular = Nachricht schreiben, montage-buchen = Betriebe reichen ein Projekt mit Unterlagen ein, telefon = anrufen, whatsapp = Nachricht am Handy. Höchstens zwei Karten, und nicht bei jeder Antwort.",
  input: z.object({ wege: z.array(z.enum(WAYS)).min(1).max(3) }),
  status: "Sucht den passenden Weg …",
  run: async ({ wege }, context: WebsiteContext) => {
    const open = WAYS.filter(
      (way) => wege.includes(way) && isWayOpen(way, context)
    );
    if (!open.length) throw new ToolError(NOT_OPEN);
    const closed = wege.filter((way) => !open.includes(way));
    return {
      data: [
        `Unter deiner Antwort stehen jetzt Karten zu: ${open.join(", ")}.`,
        ...(closed.length
          ? [`Gerade nicht verfügbar: ${closed.join(", ")}.`]
          : []),
      ].join(" "),
      cards: open.map((way) => cardFor({ kind: "way", way })),
    };
  },
});

const requestTool = defineTool({
  name: "anfrage_vorbereiten",
  description:
    "Zeigt unter deiner Antwort ein kurzes Formular für eine Anfrage an SYNERGIE und trägt das Anliegen ein. Nimm es, wenn jemand ein Angebot, einen Termin oder einen Rückruf möchte oder sagt, dass SYNERGIE sich melden soll. Name, E-Mail und Telefon trägt der Besucher selbst ein: Frag nie danach. Er prüft den Text und schickt ihn selbst ab, du verschickst nichts.",
  input: z.object({
    anliegen: z
      .string()
      .min(1)
      .max(REQUEST_LIMITS.concern)
      .describe(
        "Zusammenfassung aus Sicht des Besuchers, in seiner Sprache: worum es geht und welche Eckdaten er genannt hat. Nur was er gesagt hat, keine Preise und keine Einschätzung von dir. Höchstens etwa 100 Wörter."
      ),
    ort: z
      .string()
      .max(REQUEST_LIMITS.place)
      .optional()
      .describe("Ort des Projekts, wenn genannt"),
  }),
  status: "Bereitet das Formular vor …",
  run: async ({ anliegen, ort }) => ({
    data: "Das Formular steht unter deiner Antwort. Gesendet ist noch nichts. Sag in ein bis zwei Sätzen, dass der Besucher den Text prüfen, seine Kontaktdaten eintragen und absenden kann.",
    cards: [
      cardFor({
        kind: "request",
        concern: anliegen.trim(),
        place: ort?.trim() ?? "",
      }),
    ],
  }),
});

export const WEBSITE_TOOLS: readonly AssistantTool<WebsiteContext>[] = [
  readPageTool,
  pvTool,
  adviserTool,
  fundingTool,
  waysTool,
  requestTool,
];
