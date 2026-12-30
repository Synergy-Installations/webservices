import { describe, expect, it, vi } from "vitest";
vi.mock("@com.synergy/frontend-backend-dashboard/settings", () => ({
  MONTAGE_SETTINGS_ID: "montageScheduling",
  default: {},
}));
import { DEFAULT_MONTAGE_CONFIG } from "../config";
import { isDayKey } from "../../platform/inputs";
import {
  daysBetween,
  describeDurationRules,
  groupDays,
  montageSettingsChanges,
  parseMontageSettings,
} from "../settingsForm";

const parse = (changes: Record<string, unknown> = {}) =>
  parseMontageSettings({ ...DEFAULT_MONTAGE_CONFIG, ...changes });

describe("parseMontageSettings", () => {
  it("accepts the standard as it is", () => {
    expect(parse()).toEqual({ value: DEFAULT_MONTAGE_CONFIG });
  });

  it("reads what is typed in the form", () => {
    expect(
      parse({
        workingWeekdays: [5, 1, 1, 9],
        bufferDays: "1",
        durationRules: [
          { maxKwp: "12,5", daysPerTeam: "2" },
          { maxKwp: "", daysPerTeam: "4" },
        ],
        additionalNonWorkingDays: ["2027-01-04", "2026-12-28", "2026-12-28"],
      })
    ).toEqual({
      value: {
        ...DEFAULT_MONTAGE_CONFIG,
        workingWeekdays: [1, 5],
        bufferDays: 1,
        durationRules: [
          { maxKwp: 12.5, daysPerTeam: 2 },
          { maxKwp: null, daysPerTeam: 4 },
        ],
        additionalNonWorkingDays: ["2026-12-28", "2027-01-04"],
      },
    });
  });

  it("reads half days for difficult work, and nothing finer", () => {
    const surcharges = (changes: object) => {
      const parsed = parse({
        surcharges: { ...DEFAULT_MONTAGE_CONFIG.surcharges, ...changes },
      });
      return "value" in parsed
        ? parsed.value.surcharges
        : parsed.errors.surcharges;
    };
    expect(
      surcharges({
        steepRoof: "1,5",
        roofTypes: [{ type: "falz", days: "0,5" }],
      })
    ).toMatchObject({
      steepRoof: 1.5,
      roofTypes: expect.arrayContaining([
        { type: "falz", days: 0.5 },
        { type: "trapez", days: 0 },
      ]),
    });
    expect(surcharges({ steepRoof: "0,3" })).toMatch(/halbe oder ganze Tage/);
    expect(surcharges({ steepRoof: "" })).toMatch(/halbe oder ganze Tage/);
    expect(surcharges({ steepFromDegrees: "120" })).toMatch(/1 bis 90 Grad/);
  });

  it.each([
    ["workingWeekdays", { workingWeekdays: [] }],
    ["durationRules", { durationRules: [] }],
    ["durationRules", { durationRules: [{ maxKwp: null, daysPerTeam: 0 }] }],
    ["durationRules", { durationRules: [{ maxKwp: null, daysPerTeam: 1.5 }] }],
    [
      "durationRules",
      {
        durationRules: [
          { maxKwp: 20, daysPerTeam: 1 },
          { maxKwp: 20, daysPerTeam: 2 },
          { maxKwp: null, daysPerTeam: 3 },
        ],
      },
    ],
    [
      "durationRules",
      {
        durationRules: [
          { maxKwp: "", daysPerTeam: 1 },
          { maxKwp: null, daysPerTeam: 3 },
        ],
      },
    ],
    ["bufferDays", { bufferDays: "" }],
    ["bufferDays", { bufferDays: -1 }],
    ["holdTtlMinutes", { holdTtlMinutes: 4 }],
    ["leadHeavyWeeks", { leadBaseWeeks: 4, leadHeavyWeeks: 3 }],
    ["horizonDays", { horizonDays: 21 }],
    ["twoTeamHalving", { twoTeamHalving: "yes" }],
    ["additionalNonWorkingDays", { additionalNonWorkingDays: ["2027-02-30"] }],
  ])("says what is wrong with %s", (field, changes) => {
    expect(parse(changes)).toEqual({
      errors: { [field]: expect.any(String) },
    });
  });

  it("refuses anything else", () => {
    expect(parseMontageSettings(null)).toHaveProperty("errors");
  });
});

describe("Betriebsurlaub", () => {
  it("knows real days", () => {
    expect(isDayKey("2028-02-29")).toBe(true);
    expect(isDayKey("2027-02-29")).toBe(false);
    expect(isDayKey("01.02.2027")).toBe(false);
  });

  it("turns a period into days and back", () => {
    const days = daysBetween("2026-12-30", "2027-01-02");
    expect(days).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(groupDays([...days, "2027-05-07"].reverse())).toEqual([
      { from: "2026-12-30", to: "2027-01-02" },
      { from: "2027-05-07", to: "2027-05-07" },
    ]);
    // Also across the change to summer time.
    expect(daysBetween("2027-03-27", "2027-03-29")).toHaveLength(3);
  });

  it("gives nothing for a wrong or endless period", () => {
    expect(daysBetween("2027-01-02", "2027-01-01")).toEqual([]);
    expect(daysBetween("", "2027-01-01")).toEqual([]);
    expect(daysBetween("2027-01-01", "2090-01-01")).toEqual([]);
  });
});

describe("montageSettingsChanges", () => {
  it("is ready to read", () => {
    const after = {
      ...DEFAULT_MONTAGE_CONFIG,
      workingWeekdays: [1, 2, 3, 4],
      additionalNonWorkingDays: ["2026-12-24", "2026-12-25"],
    };
    const changes = montageSettingsChanges(DEFAULT_MONTAGE_CONFIG, after);
    expect(changes).toContainEqual({
      key: "Arbeitstage",
      before: ["Mo", "Di", "Mi", "Do", "Fr"],
      after: ["Mo", "Di", "Mi", "Do"],
    });
    expect(changes).toContainEqual({
      key: "Betriebsurlaub",
      before: [],
      after: ["24.12.2026 bis 25.12.2026"],
    });
  });

  it("describes the sizes", () => {
    expect(
      describeDurationRules([
        { maxKwp: 20, daysPerTeam: 1 },
        { maxKwp: null, daysPerTeam: 3 },
      ])
    ).toEqual(["unter 20 kWp: 1 Tag", "ab 20 kWp: 3 Tage"]);
    expect(describeDurationRules([{ maxKwp: null, daysPerTeam: 2 }])).toEqual([
      "jede Größe: 2 Tage",
    ]);
  });
});
