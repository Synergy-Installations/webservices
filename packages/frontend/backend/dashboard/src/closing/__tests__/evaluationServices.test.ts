import { describe, expect, it } from "vitest";
import { exampleLine, exampleOffer } from "../../offers/__tests__/exampleOffer";
import type { Offer } from "../../offers/offer";
import { evaluate, type EvaluationInput } from "../evaluation";
import { compareSections } from "../evaluationCompare";
import { evaluationCsv } from "../evaluationCsv";
import { servicesOfProjects, type ServiceFact } from "../evaluationServices";
import type { ProjectFacts } from "../projects";
import { buildCheck } from "../weeklyCheck";

const TODAY = "2027-06-30";
const RANGE = { from: "2027-06-01", to: TODAY };
const dayOf = (at: Date | string) => new Date(at).toISOString().slice(0, 10);

const PV = (size: number | null = null): ServiceFact => ({
  key: "pv",
  name: "Photovoltaik",
  isPlant: true,
  label: "Leistung",
  unit: "kWp",
  size,
});
const WALLBOX = (size: number | null = null): ServiceFact => ({
  key: "wallbox",
  name: "Wallbox",
  isPlant: false,
  label: "Anzahl",
  unit: "Stück",
  size,
});

/** Lines by service: „“ is for all of them. */
const offer = (
  lines: [service: string, euro: number][],
  accepted: boolean | null,
  services?: ServiceFact[]
): Offer => {
  const base = exampleOffer("sent");
  return {
    ...base,
    release: {
      ...base.release,
      released: {
        by: { kind: "person", userId: "a" },
        at: new Date("2027-06-05"),
      },
    },
    answer:
      accepted === null
        ? null
        : {
            accepted,
            name: "Maria Muster",
            reason: "",
            at: new Date("2027-06-10"),
            online: true,
            version: 1,
            byUserId: "b",
          },
    content: {
      ...base.content,
      ...(services
        ? { services: services.map(({ key, name }) => ({ key, name })) }
        : {}),
      lines: lines.map(([service, euro], index) => ({
        ...exampleLine({
          id: `l${index}`,
          quantity: 1,
          unit: "flat",
          unitCents: euro * 100,
        }),
        ...(service ? { service } : {}),
      })),
    },
  };
};

const project = (
  submitId: string,
  services: ServiceFact[] | undefined,
  change: Partial<ProjectFacts> = {}
): ProjectFacts => ({
  submitId,
  title: `Projekt ${submitId}`,
  source: "manual",
  createdDay: "2027-06-01",
  step: "Montage",
  stepSince: null,
  isDone: false,
  closedDay: null,
  lastChange: TODAY,
  montageDay: null,
  kwp: 0,
  offers: [],
  ...(services ? { services } : {}),
  ...change,
});

const PROJECTS = [
  project("a", [PV(10)], {
    kwp: 10,
    offers: [offer([["", 5000]], true)],
    isDone: true,
    closedDay: "2027-06-21",
  }),
  project("b", [PV(8), WALLBOX(2)], {
    kwp: 8,
    offers: [
      offer(
        [
          ["pv", 4000],
          ["wallbox", 1500],
          ["", 100],
        ],
        true,
        [PV(), WALLBOX()]
      ),
    ],
  }),
  project("c", [WALLBOX(1)], {
    offers: [offer([["wallbox", 900]], false, [WALLBOX()])],
    isDone: true,
    closedDay: "2027-06-11",
  }),
  project("d", [WALLBOX(null)], {
    offers: [offer([["wallbox", 700]], true, [WALLBOX()])],
  }),
];

const input = (change: Partial<EvaluationInput> = {}): EvaluationInput => ({
  projects: PROJECTS,
  teams: [
    {
      teamId: "t",
      name: "Team Nord",
      available: 20,
      booked: [
        { submitId: "a", days: 3 },
        { submitId: "d", days: 1 },
      ],
    },
  ],
  stays: [],
  invoices: null,
  payments: null,
  hours: null,
  range: RANGE,
  today: TODAY,
  dayOf,
  ...change,
});
const rowsOf = (change: Partial<EvaluationInput>, section: string) =>
  evaluate(input(change))
    .find(({ key }) => key === section)
    ?.rows.map(({ label, value, detail }) => [label, value, detail]);

describe("the services next to each other", () => {
  it("counts a project for each of its services", () => {
    expect(rowsOf({}, "serviceCount")).toEqual([
      ["Wallbox", "3", "75 %"],
      ["Photovoltaik", "2", "50 %"],
    ]);
  });

  it("gives each its part of an offer, and nothing twice", () => {
    const rows = evaluate(input()).find(
      ({ key }) => key === "serviceRevenue"
    )!.rows;
    expect(rows.map(({ label, amount }) => [label, amount])).toEqual([
      ["Wallbox", 2200_00],
      ["Photovoltaik", 9000_00],
      ["Für alle Leistungen", 100_00],
    ]);
    const all = evaluate(input())
      .find(({ key }) => key === "revenue")!
      .rows.find(({ key }) => key === "accepted")!.amount;
    expect(rows.reduce((sum, { amount }) => sum + (amount ?? 0), 0)).toBe(all);
  });

  it("compares how many say yes and how long it takes", () => {
    expect(rowsOf({}, "serviceQuota")).toEqual([
      ["Wallbox", "67 %", "2 von 3"],
      ["Photovoltaik", "100 %", "2 von 2"],
    ]);
    expect(rowsOf({}, "serviceDuration")).toEqual([
      ["Wallbox", "10 Tage", "1 Projekt"],
      ["Photovoltaik", "20 Tage", "1 Projekt"],
    ]);
  });

  it("never adds kWp and Stück", () => {
    expect(rowsOf({}, "serviceSize")).toEqual([
      [
        "Wallbox",
        "2 Stück",
        "Anzahl, aus 1 Projekt; bei einem fehlt die Angabe",
      ],
      ["Photovoltaik", "18 kWp", "Leistung, aus 2 Projekten"],
    ]);
    const other = { ...WALLBOX(3), unit: "kW" };
    const mixed = [
      ...PROJECTS,
      project("e", [other], { offers: [offer([["", 1]], true)] }),
    ];
    expect(rowsOf({ projects: mixed }, "serviceSize")?.[0][1]).toBe("2 Stück");
  });

  it("is not there with Photovoltaik alone or without the function", () => {
    const keys = (projects: ProjectFacts[]) =>
      evaluate(input({ projects })).map(({ key }) => key);
    const plain = keys([project("a", undefined, { kwp: 10 })]);
    expect(plain.filter((key) => key.startsWith("service"))).toEqual([]);
    expect(keys([project("a", [PV(10)], { kwp: 10 })])).toEqual(plain);
    expect(servicesOfProjects([project("a", undefined)])).toEqual([]);
  });
});

describe("one service alone", () => {
  it("leaves only its projects in every number", () => {
    const sections = evaluate(input({ service: "wallbox" }));
    const ids = new Set(
      sections.flatMap(({ rows }) =>
        rows.flatMap(({ items }) => items.map(({ submitId }) => submitId))
      )
    );
    expect(Array.from(ids).sort()).toEqual(["b", "c", "d"]);
    // Also the days of the teams, which are counted before.
    const [team] = sections.find(({ key }) => key === "teams")!.rows;
    expect(team.detail).toBe("1 von 20 Tagen");
    expect(sections.map(({ key }) => key)).toContain("serviceSize");
    expect(sections.map(({ key }) => key)).not.toContain("serviceCount");
  });
});

describe("the table and the comparison", () => {
  it("say the unit of each service", () => {
    const sections = evaluate(input());
    const compared = compareSections(
      sections,
      evaluate(input({ range: { from: "2026-06-01", to: "2026-06-30" } }))
    );
    const size = compared.find(({ key }) => key === "serviceSize")!;
    expect(size.rows[1].before).toMatchObject({ value: "0 kWp" });
    const csv = evaluationCsv(sections, RANGE, null);
    expect(csv).toMatch(/Umfang je Leistung;Wallbox;;2;Stück;/);
    expect(csv).toMatch(/Umfang je Leistung;Photovoltaik;;18;kWp;/);
  });
});

describe("the Prüfliste", () => {
  const check = (projects: ProjectFacts[]) =>
    buildCheck(
      { projects, articles: [], withOffers: false },
      { today: TODAY, unchangedDays: 30, priceMaxAgeDays: 180 }
    ).map(({ rule, text }) => [rule, text]);

  it("asks for kWp only where there is a plant", () => {
    const missing = ["power", "Die Leistung in kWp ist nicht eingetragen."];
    expect(check([project("a", undefined)])).toEqual([missing]);
    expect(check([project("a", [PV()])])).toEqual([missing]);
    expect(check([project("a", [WALLBOX(1)])])).toEqual([]);
  });

  it("asks for the size of every other service", () => {
    expect(check([project("a", [PV(5), WALLBOX()], { kwp: 5 })])).toEqual([
      ["size", "„Wallbox“: „Anzahl“ ist nicht eingetragen."],
    ]);
    // Nobody has said what it is measured in.
    expect(check([project("a", [{ ...WALLBOX(), label: "" }])])).toEqual([]);
  });
});
