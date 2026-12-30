import { describe, expect, it, vi } from "vitest";
vi.mock("@com.synergy/frontend-backend-dashboard/settings", () => ({
  MONTAGE_SETTINGS_ID: "montageScheduling",
  default: {},
}));
import messages from "../../../../../shared/internationalization/messages/at-AT.json";
import { DEFAULT_MONTAGE_CONFIG as standard } from "../config";
import {
  describePlannedDays,
  durationOptions,
  durationParts,
  formatDays,
  parseFixedDays,
  parseWorkFactors,
  plannedDays,
  ROOF_TYPES,
  WorkFacts,
} from "../duration";
import {
  extractSubmitFields,
  extractWorkFacts,
  isPowerMissing,
} from "../submitFields";

const facts = (changes: Partial<WorkFacts> = {}): WorkFacts => ({
  roofTypes: [],
  tilt: null,
  height: null,
  hasStorage: false,
  hasWallbox: false,
  ...changes,
});
const surcharges = {
  ...standard.surcharges,
  roofTypes: [
    { type: "trapez", days: 0 },
    { type: "falz", days: 0.5 },
    { type: "eternit", days: 1.5 },
  ],
};
const cfg = { ...standard, surcharges, bufferDays: 0 };
const effort = (work: WorkFacts, chosen?: string[]) => ({
  parts: durationParts(
    durationOptions(work, surcharges),
    chosen && parseWorkFactors(chosen)
  ),
  fixedDays: null,
});

describe("Dauer nach Aufwand", () => {
  it("adds what the answers name, rounded up to whole days", () => {
    const steep = effort(facts({ tilt: 40, height: 3 }));
    expect(steep.parts.map((part) => part.factor)).toEqual(["steepRoof"]);
    expect(plannedDays(10, 1, cfg, steep)).toBe(3); // 2 + ½
    const more = effort(facts({ tilt: 45, hasStorage: true, height: 9 }));
    expect(plannedDays(10, 1, cfg, more)).toBe(3); // 2 + ½ + ½
    expect(plannedDays(10, 2, cfg, more)).toBe(2); // 3 / 2
    expect(plannedDays(10, 1, cfg)).toBe(2);
  });

  it("counts only the roof with the most work", () => {
    const { parts } = effort(facts({ roofTypes: ["falz", "eternit"] }));
    expect(parts).toEqual([
      { factor: "roof", label: "Untergrund Faserplatten", days: 1.5 },
    ]);
    expect(effort(facts({ roofTypes: ["trapez"] })).parts).toEqual([]);
  });

  it("follows the choice of the office, and the days it sets", () => {
    const work = facts({ tilt: 50 });
    const chosen = effort(work, ["dismantling", "hardCabling", "unknown"]);
    expect(chosen.parts.map((part) => part.label)).toEqual([
      "Erschwerte Verlegung",
      "Demontage",
    ]);
    expect(effort(work, []).parts).toEqual([]);
    expect(plannedDays(10, 2, cfg, { ...chosen, fixedDays: 7 })).toBe(7);
  });

  it("says how the days come about", () => {
    const lines = describePlannedDays(
      12.5,
      1,
      { ...cfg, bufferDays: 1 },
      effort(facts({ tilt: 45 }))
    );
    expect(lines).toEqual([
      "12,5 kWp: 2 Tage",
      "Steildach: + ½ Tag",
      "Aufgerundet auf ganze Tage",
      "Puffer: + 1 Tag",
    ]);
    expect(describePlannedDays(0, 1, cfg)[0]).toContain("Leistung fehlt");
    expect(describePlannedDays(5, 1, cfg, { parts: [], fixedDays: 4 })).toEqual(
      ["Vom Büro festgelegt"]
    );
    expect([0.5, 1, 1.5, 2].map(formatDays)).toEqual([
      "½ Tag",
      "1 Tag",
      "1½ Tage",
      "2 Tage",
    ]);
  });

  it("reads what a request sends", () => {
    expect(parseWorkFactors("steepRoof,wallbox")).toEqual([
      "steepRoof",
      "wallbox",
    ]);
    expect(parseWorkFactors("")).toEqual([]);
    expect(parseWorkFactors(null)).toBeNull();
    expect(["5", 5, "0", "2.5", 500, "", null].map(parseFixedDays)).toEqual([
      5,
      5,
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("extractWorkFacts", () => {
  const form = (uid: string, rest: object) => ({
    [`${uid}-ab12c`]: { uid, ...rest },
  });

  it("reads roof, tilt, height, Speicher and Wallbox from the answers", () => {
    const submit = {
      data: {
        q: {
          form: {
            ...form("interested-products-dachtyp", {
              options: { "falz-x1y2z": { uid: "falz", title: "Falz" } },
              selected: { selectedOptionsUid: ["falz-x1y2z"] },
            }),
            ...form("interested-products-range-dachneigung", {
              selected: { selectedValue: "42,5" },
            }),
            ...form("interested-products-range-height", {
              selected: { selectedValue: "12" },
            }),
            ...form("interested-products-schnittstelle", {
              options: { s: { uid: "speicher", title: "Speicher" } },
              selected: { selectedOptionsUid: ["s"] },
            }),
          },
        },
      },
    };
    expect(extractWorkFacts(submit)).toEqual({
      roofTypes: ["falz"],
      tilt: 42.5,
      height: 12,
      hasStorage: true,
      hasWallbox: false,
    });
  });

  it("knows an Anfrage without a size", () => {
    expect(isPowerMissing(extractSubmitFields({ data: {} }).kWp)).toBe(true);
    expect(isPowerMissing(4.5)).toBe(false);
    expect(extractWorkFacts({ manual: { services: ["Wallbox"] } })).toEqual(
      facts({ hasWallbox: true })
    );
  });

  it("names every roof of the questionnaire", () => {
    const questions = Object.values(
      (messages as any).LandingPage.ContactUs.Funnel.questions
    ) as { form?: Record<string, any> }[];
    const roof = questions.flatMap((question) =>
      Object.entries(question.form ?? {})
        .filter(([key]) => key === "interested-products-dachtyp")
        .map(([, value]) => value)
    )[0];
    expect(
      Object.entries<any>(roof.options).map(([type, { title }]) => ({
        type,
        label: title,
      }))
    ).toEqual(ROOF_TYPES);
  });
});
