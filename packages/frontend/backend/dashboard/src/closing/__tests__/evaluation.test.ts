import { describe, expect, it } from "vitest";
import { exampleLine, exampleOffer } from "../../offers/__tests__/exampleOffer";
import type { Offer } from "../../offers/offer";
import {
  countedOffer,
  evaluate,
  type EvaluationInput,
  parseRange,
  rangeOf,
} from "../evaluation";
import {
  changeText,
  comparedRange,
  compareSections,
} from "../evaluationCompare";
import { evaluationCsv } from "../evaluationCsv";
import { median } from "../evaluationRows";
import { stepStays } from "../stepStays";
import type { ProjectFacts } from "../projects";

const TODAY = "2027-06-30";
const dayOf = (at: Date | string) => new Date(at).toISOString().slice(0, 10);

const offer = (
  released: string | null,
  euro: number,
  answer?: [day: string, accepted: boolean],
  change: Partial<Offer> = {}
): Offer => {
  const base = exampleOffer(released ? "sent" : "draft");
  return {
    ...base,
    release: {
      ...base.release,
      released: released
        ? { by: { kind: "person", userId: "a" }, at: new Date(released) }
        : null,
    },
    answer: answer
      ? {
          accepted: answer[1],
          name: "Maria Muster",
          reason: "",
          at: new Date(answer[0]),
          online: true,
          version: 1,
          byUserId: "b",
        }
      : null,
    content: {
      ...base.content,
      lines: [
        exampleLine({ quantity: 1, unit: "flat", unitCents: euro * 100 }),
      ],
    },
    ...change,
  };
};

const project = (
  submitId: string,
  createdDay: string,
  change: Partial<ProjectFacts> = {}
): ProjectFacts => ({
  submitId,
  title: `Projekt ${submitId}`,
  source: "funnel",
  createdDay,
  step: null,
  stepSince: null,
  isDone: false,
  closedDay: null,
  lastChange: createdDay,
  montageDay: null,
  kwp: 10,
  offers: [],
  ...change,
});

const invoice = (
  submitId: string,
  name: string,
  day: string,
  euro: number
) => ({ submitId, name, day, netCents: euro * 100 });
const NORD = { id: "t1", name: "Team Nord" };

/**
 * Five Anfragen, small enough to count by hand:
 * A finished everything, B is offered and planned, C said no, D is new,
 * E is from last year and accepted this year.
 */
const PROJECTS: ProjectFacts[] = [
  project("A", "2027-01-01", {
    step: "Abgeschlossen",
    isDone: true,
    offers: [offer("2027-01-11", 10_000, ["2027-01-20", true])],
    montageDay: "2027-03-02",
    closedDay: "2027-03-12",
  }),
  project("B", "2027-06-01", {
    step: "Montage",
    stepSince: "2027-06-20",
    source: "manual",
    offers: [
      offer("2027-06-15", 8_000),
      offer("2027-06-05", 7_000),
      offer(null, 99_000),
    ],
    montageDay: "2027-07-10",
  }),
  project("C", "2027-02-01", {
    step: "Angebot",
    offers: [offer("2027-02-07", 5_000, ["2027-02-10", false])],
  }),
  project("D", "2027-06-28"),
  project("E", "2026-12-20", {
    step: "Angebot",
    offers: [offer("2026-12-30", 20_000, ["2027-01-05", true])],
  }),
];

const INPUT: Omit<EvaluationInput, "range"> = {
  projects: PROJECTS,
  teams: [
    {
      teamId: "t1",
      name: "Team Nord",
      available: 20,
      booked: [
        { submitId: "A", days: 2 },
        // Not one of the Anfragen this user may read.
        { submitId: "Z", days: 3 },
      ],
    },
    { teamId: "t2", name: "Team Süd", available: 0, booked: [] },
  ],
  stays: [
    { submitId: "A", step: "Angebot", days: 9, leftDay: "2027-01-20" },
    { submitId: "C", step: "Angebot", days: 4, leftDay: "2027-02-10" },
    { submitId: "A", step: "Montage", days: 41, leftDay: "2027-03-02" },
    // Last year, and one of somebody else.
    { submitId: "E", step: "Angebot", days: 90, leftDay: "2026-12-31" },
    { submitId: "Z", step: "Angebot", days: 90, leftDay: "2027-01-31" },
  ],
  invoices: [
    invoice("A", "Anzahlungsrechnung 1", "2027-02-01", 3_000),
    invoice("A", "Schlussrechnung 2", "2027-03-12", 7_000),
    invoice("E", "Rechnung 3", "2027-03-01", 5_000),
    invoice("E", "Stornorechnung 4", "2027-03-05", -5_000),
    invoice("E", "Rechnung 0", "2026-12-31", 1_000),
    invoice("Z", "Rechnung 5", "2027-03-01", 99_000),
  ],
  payments: [
    { submitId: "A", day: "2027-02-10", cents: 3_600_00 },
    { submitId: "Z", day: "2027-02-10", cents: 99_00 },
  ],
  hours: [
    { submitId: "A", team: NORD, day: "2027-03-01", hours: 16 },
    { submitId: "A", team: NORD, day: "2027-03-02", hours: 7.5 },
    { submitId: "B", team: null, day: "2027-06-29", hours: 1 },
    { submitId: "Z", team: NORD, day: "2027-03-01", hours: 100 },
    { submitId: "A", team: NORD, day: "2026-03-01", hours: 100 },
  ],
  today: TODAY,
  dayOf,
};
const RANGE = { from: "2027-01-01", to: TODAY };
const sections = evaluate({ ...INPUT, range: RANGE });
const rows = (key: string) =>
  sections
    .find((section) => section.key === key)!
    .rows.map(({ label, value, detail, items }) => [
      label,
      value,
      detail,
      items.map(({ submitId }) => submitId).join(""),
    ]);

describe("evaluate, counted by hand", () => {
  it("open Anfragen per step", () => {
    expect(rows("steps")).toEqual([
      // C since 01.02. (149 days), E since 20.12. (192 days).
      ["Angebot", "2", "im Mittel 170,5 Tage, am längsten 192 Tage", "EC"],
      ["Montage", "1", "im Mittel 10 Tage, am längsten 10 Tage", "B"],
      ["Noch ohne Schritt", "1", "im Mittel 2 Tage, am längsten 2 Tage", "D"],
    ]);
  });

  it("how long it takes", () => {
    expect(rows("duration")).toEqual([
      // A 10 days, C 6 days, B 4 days; E was offered last year.
      ["Anfrage bis Angebot", "6 Tage", "aus 3 Projekten", "ACB"],
      // B is only planned.
      ["Angebot bis Montage", "50 Tage", "aus einem Projekt", "A"],
      ["Montage bis Abschluss", "10 Tage", "aus einem Projekt", "A"],
      ["Anfrage bis Abschluss", "70 Tage", "aus einem Projekt", "A"],
    ]);
  });

  it("what became of the offers", () => {
    expect(rows("quota")).toEqual([
      ["Angenommen", "33 %", "1 von 3", "A"],
      ["Abgelehnt", "33 %", "1 von 3", "C"],
      ["Ohne Antwort", "33 %", "1 von 3", "B"],
    ]);
  });

  it("the money", () => {
    expect(
      rows("revenue").map(([label, value, detail, items]) => [
        label,
        value.replace(/\u00a0/g, " "),
        detail,
        items,
      ])
    ).toEqual([
      // 10.000 + 8.000 + 5.000; only the last offer of B.
      ["Angeboten", expect.stringContaining("23.000,00"), "3 Angebote", "ABC"],
      // 10.000 + 20.000: E said yes this year.
      ["Angenommen", expect.stringContaining("30.000,00"), "2 Angebote", "EA"],
      // 3.000 + 7.000; what was taken back adds up to nothing.
      [
        "Verrechnet",
        expect.stringContaining("10.000,00"),
        "4 Rechnungen",
        "AE",
      ],
      [
        "Bezahlt, mit Steuer",
        expect.stringContaining("3.600,00"),
        "1 Zahlung",
        "A",
      ],
    ]);
    const billed = sections.find(({ key }) => key === "revenue")!.rows[2];
    expect(billed.items[0].detail).toContain(
      "Anzahlungsrechnung 1, Schlussrechnung 2"
    );
  });

  it("asks nothing about what the company does not use", () => {
    const without = evaluate({
      ...INPUT,
      invoices: null,
      payments: null,
      hours: null,
      range: RANGE,
    });
    expect(without.map(({ key }) => key)).not.toContain("hours");
    const revenue = without.find(({ key }) => key === "revenue")!;
    expect(revenue.rows.map(({ key }) => key)).toEqual(["offered", "accepted"]);
    expect(revenue.counted).not.toContain("Verrechnet");
  });

  it("how long each step takes", () => {
    expect(rows("stepDays")).toEqual([
      ["Montage", "41 Tage", "aus einem Projekt", "A"],
      ["Angebot", "6,5 Tage", "aus 2 Projekten", "AC"],
    ]);
  });

  it("the hours of each team", () => {
    expect(rows("hours")).toEqual([
      ["Team Nord", "23,5 Stunden", "an 2 Tagen", "A"],
      ["Ohne Team", "1 Stunde", "an einem Tag", "B"],
    ]);
  });

  it("teams, without names of other Anfragen", () => {
    expect(rows("teams")).toEqual([
      ["Team Nord", "25 %", "5 von 20 Tagen", "A"],
      ["Team Süd", "–", "0 von 0 Tagen", ""],
    ]);
  });

  it("where the Anfragen come from", () => {
    expect(rows("sources")).toEqual([
      ["Fragebogen", "3", "75 %, davon 1 angenommen", "ACD"],
      ["Vom Büro aufgenommen", "1", "25 %, davon 0 angenommen", "B"],
    ]);
  });

  it("stays quiet without anything to count", () => {
    const empty = evaluate({
      projects: [],
      teams: [],
      stays: [],
      invoices: [],
      payments: [],
      hours: [],
      range: { from: TODAY, to: TODAY },
      today: TODAY,
      dayOf,
    });
    expect(
      empty
        .filter(({ key }) => key !== "duration")
        .every((section) => section.rows.length === 0)
    ).toBe(true);
  });
});

it("counts one offer per Anfrage and no withdrawn one", () => {
  const accepted = offer("2027-01-01", 1_000, ["2027-01-02", true]);
  const later = offer("2027-02-01", 2_000);
  expect(countedOffer([later, accepted], dayOf)?.netCents).toBe(1_000_00);
  const withdrawn = {
    ...later,
    release: { ...later.release, state: "withdrawn" as const },
  };
  expect(countedOffer([withdrawn], dayOf)).toBeNull();
});

describe("compared with another time", () => {
  const LAST_YEAR = { from: "2026-01-01", to: "2026-06-30" };
  const compare = (range: typeof RANGE) =>
    compareSections(sections, evaluate({ ...INPUT, range }));
  const before = (
    key: string,
    range = { from: "2026-07-01", to: "2026-12-31" }
  ) =>
    compare(range)
      .find((section) => section.key === key)!
      .rows.map((row) => [
        row.label,
        row.value.replace(/\u00a0/g, " "),
        row.before?.value.replace(/\u00a0/g, " "),
        row.before?.change,
      ]);

  it("puts the earlier number next to it", () => {
    expect(before("sources")).toEqual([
      ["Fragebogen", "3", "1", "+200 %"],
      ["Vom Büro aufgenommen", "1", "0", ""],
    ]);
    // E was offered last year; nobody else was.
    expect(before("quota")[0]).toEqual([
      "Angenommen",
      "33 %",
      "100 %",
      "−67 Punkte",
    ]);
    expect(before("stepDays")).toEqual([
      ["Montage", "41 Tage", "–", ""],
      ["Angebot", "6,5 Tage", "90 Tage", "−83,5 Tage"],
    ]);
    expect(before("steps")[0][2]).toBeUndefined();
  });

  it("keeps a row that was only there before", () => {
    const now = evaluate({
      ...INPUT,
      range: { from: "2027-06-28", to: TODAY },
    });
    const teams = compareSections(now, sections).find(
      ({ key }) => key === "hours"
    )!.rows;
    expect(
      teams.map(({ label, value, before }) => [label, value, before?.value])
    ).toEqual([
      ["Ohne Team", "1 Stunde", "1 Stunde"],
      ["Team Nord", "0 Stunden", "23,5 Stunden"],
    ]);
  });

  it("finds the time before", () => {
    const range = (from: string, to: string) => ({ from, to });
    expect(comparedRange(RANGE, "none")).toBeNull();
    expect(comparedRange(RANGE, "year")).toEqual(LAST_YEAR);
    expect(comparedRange(range("2028-02-29", "2028-02-29"), "year")).toEqual(
      range("2027-02-28", "2027-02-28")
    );
    // Whole months, however long they are.
    expect(comparedRange(range("2027-02-01", "2027-02-28"), "before")).toEqual(
      range("2027-01-01", "2027-01-31")
    );
    expect(comparedRange(range("2026-01-01", "2026-12-31"), "before")).toEqual(
      range("2025-01-01", "2025-12-31")
    );
    expect(comparedRange(range("2027-03-10", "2027-03-12"), "before")).toEqual(
      range("2027-03-07", "2027-03-09")
    );
  });

  it("says nothing where a percentage would be nonsense", () => {
    expect(changeText({ amount: 5, unit: "count" }, 0)).toBe("");
    expect(changeText({ amount: 5, unit: "count" }, 5)).toBe("gleich");
    expect(changeText({ amount: 34, unit: "percent" }, 33)).toBe("+1 Punkt");
    expect(changeText({ amount: null, unit: "days" }, 3)).toBe("");
  });
});

it("writes a table Excel can calculate with", () => {
  const range = { from: "2026-07-01", to: "2026-12-31" };
  const compared = compareSections(sections, evaluate({ ...INPUT, range }));
  const csv = evaluationCsv(compared, RANGE, range);
  const lines = csv.split("\r\n");
  expect(lines[0]).toBe(
    "\ufeffFrage;Zeile;Anfrage;Wert 01.01.2027 bis 30.06.2027;Einheit;Wert 01.07.2026 bis 31.12.2026;Dazu"
  );
  expect(lines).toContain("Umsatz;Verrechnet;;10000;Euro;1000;4 Rechnungen");
  expect(lines).toContain(
    "Stunden je Team;Team Nord;Projekt A;23,5;Stunden;;23,5 Stunden"
  );
  // A title must not run as a formula.
  const [first] = sections;
  const evil = {
    ...first,
    rows: [
      {
        ...first.rows[0],
        items: [{ ...first.rows[0].items[0], title: "=1+1;x" }],
      },
    ],
  };
  expect(evaluationCsv([evil], RANGE, null)).toContain(`;"'=1+1;x";`);
});

describe("stepStays", () => {
  const project = (closedDay: string | null = null) => ({
    submitId: "A",
    createdDay: "2027-01-01",
    closedDay,
  });
  const move = (day: string, before: string | null, after: string | null) => ({
    day,
    before,
    after,
  });

  it("adds up the days on each step it has left", () => {
    const moves = [
      move("2027-01-05", "a", "b"),
      move("2027-01-08", "b", "a"),
      move("2027-01-10", "a", "c"),
    ];
    expect(stepStays(project(), moves)).toEqual([
      { submitId: "A", stepId: "a", days: 6, leftDay: "2027-01-10" },
      { submitId: "A", stepId: "b", days: 3, leftDay: "2027-01-08" },
    ]);
    // Closed on „c“; later clicks do not count.
    expect(
      stepStays(project("2027-01-20"), [
        ...moves,
        move("2027-02-01", "c", "a"),
      ]).map(({ stepId, days }) => [stepId, days])
    ).toEqual([
      ["a", 6],
      ["b", 3],
      ["c", 10],
    ]);
  });

  it("leaves out a step it is on again", () => {
    expect(
      stepStays(project(), [
        move("2027-01-05", "a", "b"),
        move("2027-01-08", "b", "a"),
      ]).map(({ stepId }) => stepId)
    ).toEqual(["b"]);
    expect(stepStays(project(), [])).toEqual([]);
  });
});

it("reads the time", () => {
  expect(median([])).toBeNull();
  expect(rangeOf("month", TODAY)).toEqual({ from: "2027-06-01", to: TODAY });
  expect(rangeOf("lastMonth", TODAY)).toEqual({
    from: "2027-05-01",
    to: "2027-05-31",
  });
  expect(rangeOf("lastYear", TODAY)).toEqual({
    from: "2026-01-01",
    to: "2026-12-31",
  });
  expect(parseRange("2027-01-01", "2027-02-01")).toHaveProperty("value");
  expect(parseRange("2027-02-01", "2027-01-01")).toHaveProperty("error");
  expect(parseRange("2020-01-01", "2027-01-01")).toHaveProperty("error");
  expect(parseRange(null, "x")).toHaveProperty("error");
});
