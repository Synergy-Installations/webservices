import { describe, expect, it, vi } from "vitest";
vi.mock("@com.synergy/frontend-backend-dashboard/settings", () => ({
  MONTAGE_SETTINGS_ID: "montageScheduling",
  default: {},
}));
import { DEFAULT_MONTAGE_CONFIG as cfg } from "../config";
import {
  describePlannedDays,
  plannedDays,
  type ServiceWork,
  type WorkEffort,
} from "../duration";
import { montageSettingsChanges, parseMontageSettings } from "../settingsForm";
import { splitAppointments } from "../splitAppointments";

const klima: ServiceWork = {
  key: "klima",
  name: "Klimaanlage",
  size: "3 Stück",
  hours: 16,
};
const pumpe: ServiceWork = {
  key: "waermepumpe",
  name: "Wärmepumpe",
  size: "",
  hours: 24,
  missing: "Heizlast",
};
const effort = (
  work: ServiceWork[],
  hasPlant = false,
  rest: Partial<WorkEffort> = {}
): WorkEffort => ({
  parts: [],
  fixedDays: null,
  services: { hasPlant, work },
  ...rest,
});

describe("Dauer nach Leistungen", () => {
  it("turns hours into working days of the company", () => {
    expect(plannedDays(0, 1, cfg, effort([klima]))).toBe(2);
    expect(
      plannedDays(0, 1, { ...cfg, hoursPerDay: 10 }, effort([klima]))
    ).toBe(2);
    expect(
      plannedDays(0, 1, { ...cfg, hoursPerDay: 7.5 }, effort([klima]))
    ).toBe(3);
    expect(describePlannedDays(0, 1, cfg, effort([klima]))).toEqual([
      "Klimaanlage (3 Stück): 16 Stunden",
      "Ein Arbeitstag hat 8 Stunden",
    ]);
  });

  it("adds the plant and every service before it rounds", () => {
    const wallbox = { ...klima, key: "wallbox", name: "Wallbox", hours: 6 };
    const both = effort([wallbox, { ...wallbox, key: "speicher" }], true);
    // 2 days for the plant, 12 hours are 1½ days
    expect(plannedDays(10, 1, cfg, both)).toBe(4);
    expect(plannedDays(10, 2, cfg, both)).toBe(2);
    expect(describePlannedDays(10, 1, cfg, both)).toEqual([
      "10 kWp: 2 Tage",
      "Wallbox (3 Stück): 6 Stunden",
      "Wallbox (3 Stück): 6 Stunden",
      "Ein Arbeitstag hat 8 Stunden",
      "Aufgerundet auf ganze Tage",
    ]);
  });

  it("says what is missing, and never plans nothing", () => {
    expect(describePlannedDays(0, 1, cfg, effort([pumpe]))[0]).toBe(
      "Wärmepumpe: mindestens 24 Stunden, Heizlast fehlt"
    );
    const unknown = effort([{ ...klima, hours: 0 }]);
    expect(plannedDays(0, 1, cfg, unknown)).toBe(1);
    expect(describePlannedDays(0, 1, cfg, unknown)).toEqual([
      "Klimaanlage (3 Stück): noch keine Dauer eingetragen",
      "Aufgerundet auf ganze Tage",
    ]);
  });

  it("counts surcharges and the reserve, and keeps what the office set", () => {
    const more = effort([klima], false, {
      parts: [{ factor: "steepRoof", label: "Steildach", days: 0.5 }],
    });
    expect(plannedDays(0, 1, { ...cfg, bufferDays: 1 }, more)).toBe(4);
    expect(plannedDays(0, 1, cfg, { ...more, fixedDays: 7 })).toBe(7);
  });

  it("has the hours of a day in the settings, also for old forms", () => {
    const { hoursPerDay: _, ...old } = cfg;
    expect(parseMontageSettings(old)).toEqual({ value: cfg });
    const typed = parseMontageSettings({ ...cfg, hoursPerDay: "7,5" });
    expect("value" in typed && typed.value.hoursPerDay).toBe(7.5);
    expect(parseMontageSettings({ ...cfg, hoursPerDay: "" })).toMatchObject({
      errors: { hoursPerDay: expect.stringContaining("1 bis 24") },
    });
    expect(
      montageSettingsChanges(cfg, { ...cfg, hoursPerDay: 9 }).find(
        ({ before, after }) => before !== after && after === 9
      )?.key
    ).toBe("Ein Arbeitstag hat (Stunden)");
  });
});

describe("Aufteilung auf mehrere Termine", () => {
  const services = [
    { key: "pv", name: "Photovoltaik", capabilities: ["dach"] },
    { key: "speicher", name: "Stromspeicher", capabilities: ["strom"] },
    { key: "klima", name: "Klimaanlage", capabilities: ["kaelte", "strom"] },
  ];
  const team = (_id: string, ...capabilities: string[]) => ({
    _id,
    name: `Team ${_id}`,
    capabilities,
  });

  it("is not needed while one team can do it all", () => {
    expect(
      splitAppointments(services, [team("a", "dach", "strom", "kaelte")])
    ).toBeNull();
    expect(splitAppointments(services.slice(0, 1), [team("b")])).toBeNull();
  });

  it("puts together what the same team can do", () => {
    expect(
      splitAppointments(services, [
        team("a", "dach", "strom"),
        team("b", "strom", "kaelte"),
      ])
    ).toEqual([
      {
        services: [
          { key: "pv", name: "Photovoltaik" },
          { key: "speicher", name: "Stromspeicher" },
        ],
        teams: [{ id: "a", name: "Team a" }],
      },
      {
        services: [{ key: "klima", name: "Klimaanlage" }],
        teams: [{ id: "b", name: "Team b" }],
      },
    ]);
  });

  it("is no help while nobody can do any part alone", () => {
    expect(splitAppointments(services, [team("a", "erdung")])).toBeNull();
    expect(splitAppointments(services, [])).toBeNull();
  });

  it("says when a part needs several teams together", () => {
    const parts = splitAppointments(services, [
      team("a", "dach", "strom"),
      team("c", "kaelte"),
    ]);
    expect(parts?.[1].teams).toEqual([]);
  });
});
