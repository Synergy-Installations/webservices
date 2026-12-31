import { describe, expect, it } from "vitest";
import {
  EMPTY_VALUES,
  isSectionEmpty,
  parseValueSection,
  readValues,
  sectionChanges,
  VALUE_SECTION_KEYS,
} from "../calculationValues";
import { EXAMPLE_VALUES, TODAY } from "./exampleValues";

const provenance = { source: "Liste", assumed: true, asOf: "2027-01-01" };
const parse = (section: string, value: unknown, from: unknown = provenance) =>
  parseValueSection({ section, value, provenance: from }, TODAY);

describe("the delivered values", () => {
  it("are empty: no price is part of the code", () => {
    for (const section of VALUE_SECTION_KEYS) {
      expect(isSectionEmpty(section, EMPTY_VALUES)).toBe(true);
    }
    expect(readValues(null)).toEqual(EMPTY_VALUES);
  });
});

describe("parseValueSection", () => {
  it("reads typed amounts and skips empty rows", () => {
    expect(
      parse("labour", {
        basis: "size",
        tiers: [
          { belowKwp: "10", cents: "100,50" },
          { belowKwp: "", cents: "" },
          { belowKwp: "", cents: "80" },
        ],
        roofs: { tile: "90", moon: "1", trapezoid: "" },
      })
    ).toEqual({
      value: {
        section: "labour",
        value: {
          basis: "size",
          tiers: [
            { belowKwp: 10, cents: 100_50 },
            { belowKwp: null, cents: 80_00 },
          ],
          roofs: { tile: 90_00 },
        },
        provenance,
      },
    });
  });

  it("needs steps in order and a price for each", () => {
    expect(
      parse("labour", {
        tiers: [
          { belowKwp: "", cents: "100" },
          { belowKwp: "30", cents: "" },
          { belowKwp: "20", cents: "x" },
        ],
      })
    ).toEqual({
      errors: {
        "tiers.0.belowKwp": "Nur die letzte Stufe darf ohne Grenze sein.",
        "tiers.1.cents": "Bitte den Preis eintragen.",
        "tiers.2.belowKwp": "Die Stufen müssen von klein nach groß gehen.",
        "tiers.2.cents": "Bitte einen Betrag eintragen, zum Beispiel 12,50.",
      },
    });
  });

  it("needs a source, but not for an empty part or for Aufschläge", () => {
    expect(parse("running", { km: "1" }, null)).toEqual({
      errors: { source: expect.any(String) },
    });
    expect(parse("running", {}, null)).toMatchObject({
      value: { value: {}, provenance: null },
    });
    expect(
      parse("margins", { private: { labour: "0", gone: "1" } }, null)
    ).toMatchObject({
      value: {
        value: { private: { labour: 0 }, company: {} },
        provenance: null,
      },
    });
  });

  it("needs the boundary only with a second list", () => {
    expect(parse("surcharges", { large: { cableDown: "3" } })).toEqual({
      errors: { boundaryKwp: expect.any(String) },
    });
    expect(parse("surcharges", { small: { cableDown: "3" } })).toHaveProperty(
      "value"
    );
  });

  it("lets a Montagepartner work cheaper, but no price is below 0", () => {
    expect(
      parse("partner", {
        scopes: { roof: "50" },
        extras: [{ label: "Ohne Kabel", cents: "-2", per: "kwp" }],
      })
    ).toMatchObject({
      value: { value: { extras: [{ cents: -2_00, per: "kwp" }] } },
    });
    expect(parse("partner", { scopes: { roof: "-50" } })).toHaveProperty(
      "errors"
    );
  });

  it("refuses unknown parts", () => {
    expect(parse("gone", {})).toHaveProperty("errors.section");
  });
});

describe("readValues", () => {
  it("gives back what was stored", () => {
    expect(readValues(JSON.parse(JSON.stringify(EXAMPLE_VALUES)))).toEqual({
      ...EXAMPLE_VALUES,
      provenance: { ...EXAMPLE_VALUES.provenance, margins: undefined },
    });
  });
});

describe("sectionChanges", () => {
  it("names each changed value", () => {
    const { night, ...running } = EXAMPLE_VALUES.running;
    expect(night).toBe(50_00);
    expect(
      sectionChanges("running", EXAMPLE_VALUES, {
        ...EXAMPLE_VALUES,
        running: { ...running, km: 2_00 },
      })
    ).toEqual([
      {
        key: "Elektro, Fahrt und Organisation: Fahrt",
        before: "1,00 €",
        after: "2,00 €",
      },
      {
        key: "Elektro, Fahrt und Organisation: Nächtigung",
        before: "50,00 €",
        after: null,
      },
    ]);
  });
});
