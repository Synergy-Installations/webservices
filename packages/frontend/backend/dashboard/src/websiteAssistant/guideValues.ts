/**
 * Guide values for the assistant. Claude passes on what a visitor said; every
 * number comes from the calculators of the website. Pure.
 */
import { z } from "zod";
import {
  type AdviserAnswers,
  type AdviserCase,
  nextQuestion,
  QUESTIONS,
  UNSURE,
} from "../adviser/questions";
import { type AdviserRates, estimateFor } from "../adviser/result";
import {
  adviserFormats,
  basisText,
  estimateRows,
  sourceText,
  understoodRows,
} from "../adviser/summary";
import {
  ADVISER_BUILDINGS,
  ADVISER_PRODUCTS,
  type AdviserProduct,
  type AdviserTopic,
} from "../adviser/topics";
import type { Basis } from "../adviser/values";
import { roofKwp, suggestSize } from "../pvConfigurator/energy";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  normalizeAzimuth,
  parsePvPlan,
  PV_COVERINGS,
  PV_CUSTOMER_TYPES,
  PV_E_CARS,
  PV_HEATINGS,
  PV_LIMITS,
  PV_MOUNTS,
  PV_SITUATIONS,
  type PvPlan,
  USUAL_ANSWERS,
} from "../pvConfigurator/plan";
import type { PvGuidePrices } from "../pvConfigurator/prices";
import {
  COMPASS_POINTS,
  planRows,
  pvFormats,
  type Translate,
} from "../pvConfigurator/summary";

/** „Stromverbrauch: 4.500 kWh im Jahr“ */
type Lines = Record<string, string>;
const linesFrom = (rows: { label: string; value: string }[]): Lines =>
  Object.fromEntries(rows.map(({ label, value }) => [label, value]));

/* ---------------------------------------------------------------- PV */

export const pvInput = z.object({
  gebaeude: z
    .enum(PV_SITUATIONS)
    .describe(
      "house = Einfamilien- oder Reihenhaus, apartment = Wohnung, property = Mehrparteienhaus, business = Betrieb, farm = Landwirtschaft"
    ),
  leistung_kwp: z
    .number()
    .positive()
    .optional()
    .describe("Gewünschte Leistung der Anlage, wenn der Besucher sie nennt"),
  flaeche_m2: z
    .number()
    .positive()
    .max(PV_LIMITS.areaM2)
    .optional()
    .describe("Fläche für die Module, wenn der Besucher sie nennt"),
  speicher_kwh: z
    .number()
    .min(0)
    .optional()
    .describe("0 = ausdrücklich ohne Speicher; weglassen, wenn offen"),
  montage: z
    .enum(PV_MOUNTS)
    .optional()
    .describe(
      "pitched = geneigtes Dach (Standard), flat = Flachdach, facade = Fassade, ground = Freifläche, balcony = Balkon"
    ),
  dachdeckung: z
    .enum(PV_COVERINGS)
    .optional()
    .describe(
      "Nur bei geneigtem Dach: tiles = Ziegel (Standard), trapezoid = Trapezblech, seam = Blechfalz, corrugated = Welleternit, slate = Schindeln, bitumen = Bitumen"
    ),
  richtung: z
    .enum(COMPASS_POINTS)
    .optional()
    .describe("Wohin die Module schauen, Standard south"),
  neigung_grad: z.number().min(0).max(90).optional(),
  stromverbrauch_kwh: z
    .number()
    .positive()
    .max(PV_LIMITS.consumptionKwh)
    .optional()
    .describe("Gesamter Stromverbrauch im Jahr"),
  heizung: z
    .enum(PV_HEATINGS)
    .optional()
    .describe("Nur wenn mit Strom geheizt wird oder es geplant ist"),
  elektroauto: z.enum(PV_E_CARS).optional(),
  kunde: z
    .enum(PV_CUSTOMER_TYPES)
    .optional()
    .describe("private = Preis mit Umsatzsteuer, company = ohne"),
});
export type PvInput = z.output<typeof pvInput>;

/** Why the configurator has nothing to say; null if it has. */
export function pvProblem(input: PvInput): string | null {
  if (!input.leistung_kwp && !input.flaeche_m2) {
    return "Es fehlt die Größe: Frag nach der Fläche in m² oder nach der gewünschten Leistung in kWp.";
  }
  return (input.leistung_kwp ?? 0) > PV_LIMITS.kwp ||
    (input.speicher_kwh ?? 0) > PV_LIMITS.storageKwh
    ? "So große Anlagen plant SYNERGIE persönlich. Dafür gibt es keinen Richtwert. Biete das Kontaktformular an."
    : null;
}

const MODULE_WP = 450;

/** The words of a visitor as a plan of the PV-Konfigurator. */
export function planFrom(input: PvInput): PvPlan {
  const {
    leistung_kwp: kwp,
    flaeche_m2: areaM2,
    speicher_kwh: storageKwh,
    montage = "pitched",
    heizung = "none",
    elektroauto = "no",
  } = input;
  const base = newPvArea("area-1", montage);
  const usesHeatPump = heizung === "heatPump" || heizung === "heatPumpPlanned";
  const plan: PvPlan = {
    ...EMPTY_PV_PLAN,
    situation: input.gebaeude,
    customerType: input.kunde ?? null,
    consumptionKwh: input.stromverbrauch_kwh ?? null,
    heating: heizung,
    heatingKwh: heizung === "electric" ? USUAL_ANSWERS.heatingKwh : 0,
    heatedAreaM2: usesHeatPump ? USUAL_ANSWERS.heatedAreaM2 : 0,
    heatDemand: usesHeatPump ? USUAL_ANSWERS.heatDemand : 0,
    eCar: elektroauto,
    eCarKm: elektroauto === "no" ? 0 : USUAL_ANSWERS.eCarKm,
    areas: [
      {
        ...base,
        covering: input.dachdeckung ?? base.covering,
        azimuth: input.richtung
          ? normalizeAzimuth(COMPASS_POINTS.indexOf(input.richtung) * 45)
          : base.azimuth,
        tilt: input.neigung_grad ?? base.tilt,
        // Only the size is known: as many modules as it takes.
        ...(areaM2
          ? { mode: "area" as const, areaM2 }
          : {
              mode: "modules" as const,
              moduleWp: MODULE_WP,
              moduleCount: Math.ceil(((kwp ?? 0) * 1000) / MODULE_WP),
            }),
      },
    ],
  };
  const suggested = suggestSize(plan);
  const wished: PvPlan = {
    ...plan,
    size: {
      kwp: Math.min(kwp ?? suggested.kwp, roofKwp(plan)),
      storageKwh: storageKwh ?? suggested.storageKwh,
    },
  };
  // Same check as for a plan from outside.
  return parsePvPlan(wished) ?? wished;
}

const PV_ASSUMPTIONS: [keyof PvInput, string][] = [
  ["montage", "geneigtes Dach"],
  ["dachdeckung", "Ziegeldach"],
  ["richtung", "nach Süden"],
  ["neigung_grad", "übliche Neigung"],
  ["stromverbrauch_kwh", "üblicher Stromverbrauch für so ein Gebäude"],
  ["speicher_kwh", "Speicher nach Vorschlag des Konfigurators"],
];

/** Plan, yield and price range in the words of the PV-Konfigurator. */
export function pvAnswer(
  input: PvInput,
  guide: PvGuidePrices,
  t: Translate,
  locale: string
): Record<string, unknown> {
  const plan = planFrom(input);
  const f = pvFormats(locale);
  const { leistung_kwp: kwp, flaeche_m2: areaM2 } = input;
  const usesPower = plan.heating !== "none" || plan.eCar !== "no";
  const isTooSmall = !!kwp && !!areaM2 && kwp > roofKwp(plan);
  return {
    planung: linesFrom(planRows(plan, t, f)),
    angenommen: [
      ...(areaM2 ? [] : ["genug Platz für diese Leistung"]),
      ...PV_ASSUMPTIONS.filter(
        ([key]) =>
          input[key] === undefined &&
          (key !== "dachdeckung" || plan.areas[0].mount === "pitched")
      ).map(([, text]) => text),
      ...(usesPower ? ["übliche Werte für Heizung und Elektroauto"] : []),
    ],
    ...(isTooSmall && {
      platz: `Auf die genannte Fläche passen höchstens ${f.number(roofKwp(plan), 1)} kWp. Gerechnet ist mit dieser Größe.`,
    }),
    richtwert:
      guide.status === "ok"
        ? {
            preise: guide.prices.map(({ system, from, to }) => ({
              system,
              preis: t("price.range", { from: f.euro(from), to: f.euro(to) }),
            })),
            umsatzsteuer: t(
              guide.customerType === "private"
                ? "price.withVat"
                : "price.withoutVat"
            ),
            stand: t("price.stand", {
              date: guide.stand.split("-").reverse().join("."),
            }),
            hinweis: t("price.note"),
          }
        : { kein_preis: t(`price.reasons.${guide.reason}`) },
  };
}

/* ----------------------------------------------------------- Berater */

const answersInput = z.object(
  Object.fromEntries(
    Object.entries(QUESTIONS).map(([key, question]) => [
      key,
      question.kind === "number"
        ? z.number().min(question.min).max(question.max).optional()
        : question.kind === "choice"
          ? z.enum(question.options).optional()
          : z.array(z.enum(question.options)).optional(),
    ])
  )
);

export const adviserInput = z.object({
  thema: z
    .enum(ADVISER_PRODUCTS)
    .describe(
      "heat-pump = passt eine Wärmepumpe, storage = Speicher zu einer vorhandenen Photovoltaikanlage, renovation = Sanierung, tariff = Stromtarif mit Börsenpreis"
    ),
  gebaeude: z
    .enum(ADVISER_BUILDINGS)
    .describe(
      "house = Einfamilienhaus, row = Reihen- oder Doppelhaus, apartments = Mehrparteienhaus, business = Betrieb"
    ),
  antworten: answersInput
    .describe(
      "Nur was der Besucher gesagt hat, alles andere weglassen. constructionYear = Baujahr, livingArea = Wohnfläche in m², heating = Heizung heute (other = etwas anderes, dann otherHeating), fuelUse = Verbrauch zum Heizen im Jahr in kWh, bei Heizöl in Litern, bei Pellets in kg, emission = Wärme über Fußboden oder Heizkörper, pvKwp = Leistung der Photovoltaikanlage, pvAge = ihr Alter (new unter 5, middle 5 bis 12, old über 12 Jahre), powerUse = Stromverbrauch im Jahr in kWh, daytime = untertags zu Hause, shiftable = was sich verschieben lässt, special = Denkmalschutz oder Schäden, done = schon gedämmt oder getauscht"
    )
    .optional(),
});
export type AdviserInput = z.output<typeof adviserInput>;

/** The topic a visitor of the Berater would have chosen for it. */
const TOPICS: Record<AdviserProduct, AdviserTopic> = {
  "heat-pump": "heating",
  storage: "storage",
  renovation: "renovation",
  tariff: "costs",
};

/** What the visitor did not say counts as „Weiß ich nicht“. */
export function caseFrom({
  thema: product,
  gebaeude: building,
  antworten,
}: AdviserInput): AdviserCase {
  const answers = { ...antworten } as AdviserAnswers;
  for (
    let open = nextQuestion(product, building, answers);
    open;
    open = nextQuestion(product, building, answers)
  ) {
    answers[open] = UNSURE;
  }
  return { version: 1, topic: TOPICS[product], building, product, answers };
}

/** The estimate in the words of the Berater, with what it rests on. */
export function adviserAnswer(
  input: AdviserInput,
  rates: AdviserRates,
  t: Translate,
  locale: string
): Record<string, unknown> {
  const parsed = caseFrom(input);
  const f = adviserFormats(locale);
  const estimate = estimateFor(parsed, rates);
  const understood = understoodRows(parsed, t, f);
  const bases: Basis[] =
    "reason" in estimate
      ? []
      : [
          ...estimate.figures.flatMap((figure) => figure.bases),
          ...estimate.bases,
        ];
  return {
    angaben: linesFrom(understood.filter(({ assumed }) => !assumed)),
    angenommen: linesFrom(understood.filter(({ assumed }) => assumed)),
    einschaetzung: linesFrom(estimateRows(estimate, input.thema, t, f)),
    ...(!("reason" in estimate) && {
      gut_zu_wissen: estimate.hints.map(({ key }) => t(`hints.${key}`)),
      grundlagen: Array.from(
        new Set(
          bases.map(
            (basis) => `${basisText(basis, t, f)} (${sourceText(basis, t, f)})`
          )
        )
      ),
      hinweis: t("result.noGuarantee"),
    }),
  };
}
