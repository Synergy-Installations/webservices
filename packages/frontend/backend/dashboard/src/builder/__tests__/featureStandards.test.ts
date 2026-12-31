import { describe, expect, it } from "vitest";
import {
  featureStandardChanges,
  parseFeatureStandards,
  readFeatureStandards,
  standardsOf,
} from "../featureStandards";

const parse = (kind: object) => parseFeatureStandards({ subcontractor: kind });

describe("the standards for other companies", () => {
  it("keep what is chosen for each kind", () => {
    const parsed = parse({
      stepTasks: { on: true, config: {}, locked: true },
      bookingHold: {
        on: true,
        config: { holdDays: "10", reminderDaysBefore: "2" },
      },
    });
    expect(parsed).toEqual({
      value: {
        subcontractor: {
          stepTasks: { on: true, config: {}, locked: true },
          bookingHold: {
            on: true,
            config: { holdDays: 10, reminderDaysBefore: 2 },
            locked: false,
          },
        },
        business: {},
      },
    });
    const { value } = parsed as any;
    expect(readFeatureStandards(value)).toEqual(value);
    expect(standardsOf(value, "business")).toEqual({});
    expect(standardsOf(value, "operator")).toBeNull();
  });

  it("refuse what is about the platform, unknown or wrong", () => {
    expect(
      parse({
        companies: { on: true, config: {} },
        nothing: { on: true },
        bookingHold: { on: true, config: { holdDays: "0" } },
      })
    ).toMatchObject({
      errors: {
        "subcontractor.companies": "Diese Funktion gibt es hier nicht.",
        "subcontractor.nothing": "Diese Funktion gibt es hier nicht.",
        "subcontractor.bookingHold.holdDays":
          "Bitte eine ganze Zahl von 1 bis 60 eintragen.",
      },
    });
  });

  it("say what changed", () => {
    const before = readFeatureStandards(null);
    const after = readFeatureStandards({
      business: { stepTasks: { on: true, config: {}, locked: true } },
    });
    expect(featureStandardChanges(before, after)).toEqual([
      {
        key: "Geschäftskunde – Aufgaben zum Abhaken",
        before: false,
        after: true,
      },
      {
        key: "Geschäftskunde – Aufgaben zum Abhaken: Gesperrt",
        before: false,
        after: true,
      },
    ]);
  });
});
