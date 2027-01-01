/**
 * Photovoltaik before there were other services: what was calculated, planned
 * and counted then. Written before the calculation learned other services; the
 * files next to it must never change because of them. Invented numbers only.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@com.synergy/frontend-backend-dashboard/settings", () => ({
  MONTAGE_SETTINGS_ID: "montageScheduling",
  default: {},
}));
import { bookingCalendarFile } from "../../calendar/bookingIcs";
import {
  customerMail,
  teamMail,
  type BookingView,
} from "../../calendar/bookingMail";
import { evaluate } from "../../closing/evaluation";
import { evaluationCsv } from "../../closing/evaluationCsv";
import type { ProjectFacts } from "../../closing/projects";
import { buildCheck } from "../../closing/weeklyCheck";
import {
  EXAMPLE_ARTICLES,
  EXAMPLE_VALUES,
  TODAY,
} from "../../offers/__tests__/exampleValues";
import { exampleOffer } from "../../offers/__tests__/exampleOffer";
import {
  calculate,
  EMPTY_CALCULATION,
  readCalculationInput,
} from "../../offers/calculation";
import { contentFromCalculation } from "../../offers/createContent";
import { offerForCustomer } from "../../offers/customerView";
import { parseOfferContent, type OfferContent } from "../../offers/offer";
import { offerDocument } from "../../offers/offerPdf";
import { prefillCalculation } from "../../offers/prefill";
import { DEFAULT_MONTAGE_CONFIG } from "../../scheduling/config";
import {
  describePlannedDays,
  durationOptions,
  durationParts,
  plannedDays,
} from "../../scheduling/duration";

const store = (value: unknown, name: string) =>
  expect(
    typeof value === "string" ? value : `${JSON.stringify(value, null, 1)}\n`
  ).toMatchFileSnapshot(`./pvUnchanged/${name}`);

const context = {
  values: EXAMPLE_VALUES,
  articles: EXAMPLE_ARTICLES,
  today: TODAY,
  maxAgeDays: 30,
};
/** As the form sends it. */
const typed = {
  customerType: "private",
  handover: "ac",
  components: ["unterkonstruktion", "paneele", "wechselrichter", "speicher"],
  kwp: "12,5",
  modules: "30",
  roofType: "tile",
  articles: EXAMPLE_ARTICLES.map(({ _id }) => ({
    articleId: _id,
    quantity: "",
  })),
  surcharges: [
    { key: "cableDown", metres: "12" },
    { key: "steepRoof", metres: "" },
  ],
  effort: [{ key: "roofReplacement", cents: "250,00" }],
  electrical: true,
  kmPerDay: "60",
  days: "3",
  nights: "2",
  nightPersons: "3",
  storage: true,
  management: true,
  hours: "24",
  persons: "2",
  externalCents: "100,00",
};
const contentOf = (change: object = {}): OfferContent => {
  const { input } = readCalculationInput({ ...typed, ...change });
  return contentFromCalculation(input, calculate(input, context), {
    validUntil: "2027-03-31",
    recipient: "Maria Muster\nMusterstraße 1\n1000 Musterstadt",
    payment: "Nach Vereinbarung",
  });
};

describe("Photovoltaik rechnet wie vorher", () => {
  it("calculates every size, kind and roof to the cent", async () => {
    const sizes = [1, 4.44, 9.99, 10, 12.5, 29.9, 30, 99.99, 100, 250];
    const rows = sizes.flatMap((kwp) =>
      ["complete", "materialOnly", "labourOnly"].flatMap((variant) =>
        ["private", "company"].map((customerType) => {
          const { input, errors } = readCalculationInput({
            ...typed,
            kwp,
            modules: Math.ceil(kwp * 2.4),
            variant,
            customerType,
          });
          const { lines, missing, notes, totals, margin, priceCheck } =
            calculate(input, context);
          return {
            case: [kwp, variant, customerType].join(" "),
            errors,
            lines: lines.map((line) =>
              [
                line.group,
                line.id,
                line.quantity,
                line.unit,
                line.purchaseCents,
                line.markupPercent,
                line.unitCents,
              ].join(" ")
            ),
            missing: missing.map(({ what, where }) => `${where}: ${what}`),
            notes,
            totals,
            margin,
            priceCheck,
          };
        })
      )
    );
    await store(rows, "calculation.json");
  });

  it("keeps the calculation and the offer as they are stored", async () => {
    const content = contentOf();
    await store(
      {
        empty: EMPTY_CALCULATION,
        content,
        read: parseOfferContent(content, TODAY),
      },
      "content.json"
    );
    await store(
      {
        onlyWork: contentOf({ variant: "labourOnly", electrical: false }),
        onlyMaterial: contentOf({ variant: "materialOnly" }),
      },
      "variants.json"
    );
  });

  it("prints the same offer", async () => {
    const content = contentOf();
    const shown = offerForCustomer(
      exampleOffer("sent", {
        content: {
          ...content,
          lines: content.lines.map((line, index) => ({
            ...line,
            unitCents: line.unitCents ?? 500_00,
            optional: index === 1,
          })),
        },
      }),
      { acceptOnline: true, today: TODAY }
    );
    await store(shown, "customer.json");
    const document = offerDocument(shown);
    await store({ ...document, body: String(document.body) }, "document.json");
  });

  it("starts from the Anfrage as before", async () => {
    await store(
      [
        prefillCalculation({}),
        prefillCalculation({
          manual: {
            kWp: 12,
            handover: "ac",
            components: ["paneele", "speicher"],
          },
        }),
      ],
      "prefill.json"
    );
  });

  it("plans the same days", async () => {
    const work = {
      roofTypes: ["eternit"],
      tilt: 45,
      height: 12,
      hasStorage: true,
      hasWallbox: true,
    };
    const parts = durationParts(
      durationOptions(work, DEFAULT_MONTAGE_CONFIG.surcharges)
    );
    const rows = [0, 5, 19.99, 20, 29, 30, 50, 75, 100, 400].flatMap((kwp) =>
      [1, 2, 3].flatMap((teams) =>
        [
          DEFAULT_MONTAGE_CONFIG,
          { ...DEFAULT_MONTAGE_CONFIG, bufferDays: 1, twoTeamHalving: false },
        ].flatMap((cfg) =>
          [null, { parts, fixedDays: null }, { parts, fixedDays: 4 }].map(
            (effort) =>
              [
                `${kwp} kWp, ${teams} Teams, Puffer ${cfg.bufferDays}`,
                plannedDays(kwp, teams, cfg, effort),
                ...describePlannedDays(kwp, teams, cfg, effort),
              ].join(" | ")
          )
        )
      )
    );
    await store(rows, "days.json");
  });

  it("writes the same mails and calendar files", async () => {
    const view: BookingView = {
      kind: "booked",
      submitId: "a".repeat(24),
      customerName: "Maria Muster",
      phone: "",
      email: "",
      address: "Musterstraße 1, 1000 Musterstadt",
      kWp: 12.5,
      startDate: "2027-04-05",
      endDate: "2027-04-06",
      workingDays: ["2027-04-05", "2027-04-06"],
      teams: [{ id: "1", name: "Team A", color: "", labels: ["Montage"] }],
      uncovered: [],
      company: "Musterfirma",
      shortName: "Muster",
      isOperator: false,
      office: "office@example.com",
      site: "https://example.com",
    };
    for (const [name, kWp] of [
      ["known", 12.5],
      ["missing", 0],
    ] as const) {
      const shown = { ...view, kWp };
      await store(
        {
          customer: customerMail(shown),
          team: teamMail(shown, "1"),
          office: teamMail(shown, null),
          file: String(
            bookingCalendarFile(shown, { sequence: 0, forCustomer: false })
              ?.content
          ).replace(/DTSTAMP:\S+/g, "DTSTAMP"),
        },
        `mails-${name}.json`
      );
    }
  });

  it("counts the same in Auswertung and Prüfliste", async () => {
    const project = (
      name: string,
      createdDay: string,
      change: Partial<ProjectFacts>
    ): ProjectFacts => ({
      submitId: name.repeat(24),
      title: `Projekt ${name}`,
      source: "funnel",
      createdDay,
      step: "Angebot",
      stepSince: null,
      isDone: false,
      closedDay: null,
      lastChange: createdDay,
      montageDay: null,
      kwp: 10,
      offers: [],
      ...change,
    });
    const accepted = exampleOffer("sent", {
      answer: {
        accepted: true,
        name: "Maria Muster",
        reason: "",
        at: new Date("2027-03-05T10:00:00Z"),
        online: true,
        version: 1,
        byUserId: "b",
      },
    });
    const projects = [
      project("a", "2027-02-01", {
        offers: [accepted],
        montageDay: "2027-03-20",
        isDone: true,
        closedDay: "2027-03-25",
      }),
      project("b", "2027-02-10", { offers: [exampleOffer("sent")], kwp: 0 }),
      project("c", "2027-03-02", { step: null, kwp: 0 }),
    ];
    const range = { from: "2027-01-01", to: "2027-03-31" };
    const sections = evaluate({
      projects,
      range,
      today: "2027-03-31",
      dayOf: (at: Date | string) => new Date(at).toISOString().slice(0, 10),
      invoices: [],
      payments: [],
      teams: [],
      stays: [],
      hours: [],
    });
    await store(sections, "evaluation.json");
    await store(evaluationCsv(sections, range, null), "evaluation.csv");
    await store(
      buildCheck(
        { projects, articles: [], withOffers: true },
        { today: "2027-03-31", unchangedDays: 14, priceMaxAgeDays: 90 }
      ),
      "check.json"
    );
  });
});
