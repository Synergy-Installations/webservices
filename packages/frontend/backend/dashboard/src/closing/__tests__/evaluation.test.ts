import { describe, expect, it } from "vitest";
import { exampleLine, exampleOffer } from "../../offers/__tests__/exampleOffer";
import type { Offer } from "../../offers/offer";
import {
  countedOffer,
  evaluate,
  median,
  parseRange,
  rangeOf,
} from "../evaluation";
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

const sections = evaluate({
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
  range: { from: "2027-01-01", to: TODAY },
  today: TODAY,
  dayOf,
});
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

it("reads the time", () => {
  expect(median([])).toBeNull();
  expect(rangeOf("month", TODAY)).toEqual({ from: "2027-06-01", to: TODAY });
  expect(rangeOf("lastYear", TODAY)).toEqual({
    from: "2026-01-01",
    to: "2026-12-31",
  });
  expect(parseRange("2027-01-01", "2027-02-01")).toHaveProperty("value");
  expect(parseRange("2027-02-01", "2027-01-01")).toHaveProperty("error");
  expect(parseRange("2020-01-01", "2027-01-01")).toHaveProperty("error");
  expect(parseRange(null, "x")).toHaveProperty("error");
});
