import { describe, expect, it } from "vitest";
import {
  parseValueSection,
  VALUE_SECTION_KEYS,
  ValueSection,
} from "../calculationValues";
import {
  exampleValuesFile,
  readValuesFile,
  typedValues,
  valueFields,
  valueOf,
  withoutEmptyRows,
} from "../valuesForm";
import { EXAMPLE_VALUES } from "./exampleValues";

const PROVENANCE = { source: "Test", assumed: false, asOf: "2027-01-01" };

describe("the form", () => {
  it.each(VALUE_SECTION_KEYS)("shows and reads back %s", (section) => {
    const stored = EXAMPLE_VALUES[section];
    const typed = typedValues(section, stored as never);
    expect(
      parseValueSection(
        { section, value: valueOf(section, typed), provenance: PROVENANCE },
        "2027-03-10"
      )
    ).toMatchObject({ value: { section, value: stored } });
  });

  it.each(VALUE_SECTION_KEYS)("has a name for every value of %s", (section) => {
    const paths = valueFields(section, 20).map(({ path }) => path);
    expect(paths).toEqual(
      expect.arrayContaining(
        Object.keys(typedValues(section, EXAMPLE_VALUES[section] as never))
      )
    );
    const labels = valueFields(section, 20).map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("leaves out empty rows, so that a mistake is shown at its row", () => {
    expect(
      withoutEmptyRows({
        "tiers.0.belowKwp": " ",
        "tiers.0.cents": "",
        "tiers.1.belowKwp": "10",
        "tiers.1.cents": "",
        "extras.0.per": "kwp",
        basis: "size",
      })
    ).toEqual({
      "tiers.0.belowKwp": "10",
      "tiers.0.cents": "",
      basis: "size",
    });
  });
});

describe("the file to fill in", () => {
  it("has placeholders and no number to calculate with", () => {
    const file = exampleValuesFile();
    const rows = file.split("\r\n").slice(1);
    expect(rows.length).toBeGreaterThan(60);
    expect(rows.every((row) => row.endsWith(";bitte eintragen"))).toBe(true);
    expect(readValuesFile(file)).toEqual({
      error: "In der Spalte „Wert“ steht noch nichts.",
    });
  });

  it("is read back when it is filled in", () => {
    const fill = (label: string, value: string, file: string) =>
      file.replace(
        new RegExp(`(;${label};[^;]*;)bitte eintragen`),
        `$1${value}`
      );
    let file = exampleValuesFile();
    file = fill("Gerechnet wird nach", "Dachart", file);
    file = fill("Stufe 1: Anlagen unter", "10", file);
    file = fill("Stufe 1: Preis", "111,50", file);
    file = fill("Zusatz 1: gerechnet", "pauschal", file);
    expect(readValuesFile(`${file}\r\nMontage am Dach;Mond;;5`)).toEqual({
      value: {
        sections: {
          labour: {
            basis: "roof",
            "tiers.0.belowKwp": "10",
            "tiers.0.cents": "111,50",
          },
          partner: { "extras.0.per": "flat" },
        } satisfies Partial<Record<ValueSection, unknown>>,
        unknown: ["Montage am Dach: Mond"],
      },
    });
  });

  it("refuses another list", () => {
    expect(readValuesFile("Artikel;Preis\nMuster;5")).toHaveProperty("error");
  });
});
