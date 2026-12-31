import { describe, expect, it } from "vitest";
import {
  calculate,
  CalculationInput,
  EMPTY_CALCULATION,
  readCalculationInput,
} from "../calculation";
import { EMPTY_VALUES } from "../calculationValues";
import {
  CABLES,
  EXAMPLE_ARTICLES,
  EXAMPLE_VALUES,
  INVERTER,
  MODULE,
  NO_PRICE,
  TODAY,
} from "./exampleValues";

const context = {
  values: EXAMPLE_VALUES,
  articles: EXAMPLE_ARTICLES,
  today: TODAY,
};

const example: CalculationInput = {
  ...EMPTY_CALCULATION,
  handover: "wechselrichter",
  components: ["paneele", "wechselrichter", "kabelweg"],
  kwp: 10,
  modules: 25,
  roofType: "tile",
  articles: [MODULE, INVERTER, CABLES].map(({ _id }) => ({
    articleId: _id,
    quantity: null,
  })),
  surcharges: [
    { key: "cableDown", metres: 12 },
    { key: "steepRoof", metres: null },
  ],
  electrical: true,
  kmPerDay: 60,
  days: 2,
  kilometres: 120,
  storage: true,
  management: true,
  hours: 16,
  persons: 3,
  externalCents: 100_00,
};

const line = (input: Partial<CalculationInput>, id: string) =>
  calculate({ ...example, ...input }, context).lines.find(
    (entry) => entry.id === id
  );
const missingOf = (input: Partial<CalculationInput>) =>
  calculate({ ...example, ...input }, context).missing.map(({ what }) => what);

describe("the example calculation, checked by hand", () => {
  const result = calculate(example, context);

  it("has every line with its amounts", () => {
    expect(
      result.lines.map(
        ({ group, id, quantity, unit, purchaseCents, unitCents }) => [
          group,
          id.split(":")[0],
          quantity,
          unit,
          purchaseCents,
          unitCents,
        ]
      )
    ).toEqual([
      // 100 + 20 % and 1200 + 20 %
      ["material", "article", 25, "piece", 100_00, 120_00],
      ["material", "article", 1, "piece", 1200_00, 1440_00],
      // 10 kWp is not below 10: second step, 80 + 25 %
      ["labour", "mounting", 10, "kwp", 80_00, 100_00],
      // 12 m: 4 × 1.5 = 6, + 25 %
      ["labour", "surcharge", 10, "kwp", 6_00, 7_50],
      ["labour", "surcharge", 10, "kwp", 5_00, 6_25],
      ["labour", "electrical", 1, "flat", 1000_00, 1250_00],
      // 2 days with 60 km
      ["transport", "driving", 120, "km", 1_00, 1_10],
      ["organisation", "storage", 10, "kwp", 2_00, 2_20],
      ["organisation", "management", 10, "kwp", 10_00, 11_00],
      ["smallParts", "article", 10, "kwp", 10_00, 12_00],
    ]);
  });

  it("adds up", () => {
    // 3000 + 1440 | 1000 + 75 + 62.50 + 1250 | 132 | 22 + 110 | 120
    expect(result.totals).toEqual({
      netCents: 7211_50,
      taxCents: 1442_30,
      grossCents: 8653_80,
    });
    // Einkauf: 3700 + 1910 + 120 + 120 + 100 = 5950
    expect(result.margin).toEqual({
      cents: 1261_50,
      percent: 17.5,
      unknownLines: 0,
    });
    expect(result.missing).toEqual([]);
    expect(result.notes).toEqual([]);
  });

  it("is checked against the planned hours", () => {
    // 16 h × 3 × 40 = 1920, 120 km, 100 extern; + 20 % = 2568
    expect(result.priceCheck.check).toMatchObject({
      ownCents: 1920_00,
      drivingCents: 120_00,
      externalCents: 100_00,
      costCents: 2140_00,
      minimumCents: 2568_00,
      workCents: 2651_50,
      minimumPerKwp: 256_80,
      light: "good",
      words: "Der Preis reicht. Es bleiben 83,50 € über dem Mindestpreis.",
    });
  });

  it("says where each price is from", () => {
    expect(result.lines[0].price).toEqual({
      source: "Beispielliste",
      assumed: false,
      asOf: "2027-01-15",
    });
    expect(result.lines[2].price?.source).toBe(
      "Beispielliste: Montage unter 30 kWp"
    );
    expect(result.lines.every((entry) => entry.price)).toBe(true);
  });
});

describe("what is missing", () => {
  it("is named, and the line stays without a price", () => {
    const empty = calculate(example, { ...context, values: EMPTY_VALUES });
    expect(empty.missing.map(({ what }) => what)).toEqual([
      "Aufschlag für Material (Privat)",
      "Aufschlag für Kleinmaterial (Privat)",
      "Preis für die Montage am Dach",
      "Längenstufen der Aufpreise",
      "Aufpreis „Kabel hinunter“",
      "Aufpreis „Steildach“",
      "Preis für „Elektroinstallation (AC)“",
      "Preis für „Fahrt“",
      "Preis für „Lagerhaltung“",
      "Preis für „Projektmanagement“",
    ]);
    expect(empty.lines).toHaveLength(10);
    expect(empty.lines.every((entry) => entry.unitCents === null)).toBe(true);
    expect(empty.totals.grossCents).toBe(0);
    expect(empty.priceCheck.missing).toEqual([
      "Stundensatz",
      "Preis je km",
      "Mindestaufschlag",
    ]);
  });

  it("asks for the size instead of counting with 0", () => {
    expect(missingOf({ kwp: null })).toContain("Größe der Anlage in kWp");
    expect(line({ kwp: null }, "mounting")).toBeUndefined();
  });

  it("asks for modules, lengths and the amount of extra work", () => {
    expect(missingOf({ modules: null })).toContain("Zahl der Module");
    expect(
      missingOf({ surcharges: [{ key: "cableDown", metres: null }] })
    ).toEqual(["Länge für „Kabel hinunter“"]);
    expect(
      missingOf({ surcharges: [{ key: "cableDown", metres: 20 }] })
    ).toEqual(["Faktor für 20 m Länge"]);
    expect(
      missingOf({ effort: [{ key: "complexLayout", cents: null }] })
    ).toEqual(["Betrag für „Komplexe Anordnung der Paneele“"]);
  });

  it("names a component without an article", () => {
    const components = [...example.components, "speicher" as const];
    expect(missingOf({ components })).toEqual(["Artikel für „Speicher“"]);
    expect(line({ components }, "component:speicher")?.unitCents).toBeNull();
    // An article without a price is another gap.
    const articles = [
      ...example.articles,
      { articleId: NO_PRICE._id, quantity: 1 },
    ];
    expect(missingOf({ components, articles })).toEqual([
      "Preis für „Musterspeicher 10“",
    ]);
  });
});

describe("variants and Aufschläge", () => {
  it("leaves out what is not part of the offer", () => {
    const groups = (variant: CalculationInput["variant"]) =>
      Array.from(
        new Set(
          calculate({ ...example, variant }, context).lines.map(
            ({ group }) => group
          )
        )
      );
    expect(groups("labourOnly")).toEqual([
      "labour",
      "transport",
      "organisation",
    ]);
    expect(groups("materialOnly")).toEqual(["material", "smallParts"]);
  });

  it("does not ask for the price of work nobody offers", () => {
    const result = calculate(
      { ...example, variant: "materialOnly", kwp: 10 },
      {
        ...context,
        values: { ...EMPTY_VALUES, margins: EXAMPLE_VALUES.margins },
      }
    );
    expect(result.missing).toEqual([]);
  });

  it("takes the Aufschlag of the line, then of the group, then the list", () => {
    const id = `article:${MODULE._id}`;
    expect(line({}, id)?.unitCents).toBe(120_00);
    expect(line({ margins: { material: 30 } }, id)?.unitCents).toBe(130_00);
    expect(
      line({ margins: { material: 30 }, lineMargins: { [id]: 0 } }, id)
        ?.unitCents
    ).toBe(100_00);
    expect(line({ customerType: "company" }, id)?.unitCents).toBe(110_00);
  });

  it("takes the second list for large systems", () => {
    expect(line({ kwp: 100 }, "surcharge:cableDown")?.purchaseCents).toBe(4_50);
    expect(missingOf({ kwp: 100 })).toEqual([
      "Aufpreis „Steildach“ für große Anlagen",
    ]);
  });

  it("takes typed amounts as they are", () => {
    const effort = [{ key: "roofStructure" as const, cents: 300_00 }];
    expect(line({ effort }, "effort:roofStructure")).toMatchObject({
      unitCents: 300_00,
      purchaseCents: null,
      price: { assumed: true, asOf: TODAY },
    });
    const { margin } = calculate({ ...example, effort }, context);
    // The Einkauf is not known, so it does not make the margin look better.
    expect(margin).toMatchObject({ cents: 1261_50, unknownLines: 1 });
  });
});

describe("prices by roof type", () => {
  const values = {
    ...EXAMPLE_VALUES,
    labour: { ...EXAMPLE_VALUES.labour, basis: "roof" as const },
  };
  const mounting = (roofType: CalculationInput["roofType"]) => {
    const result = calculate({ ...example, roofType }, { ...context, values });
    return {
      line: result.lines.find(({ id }) => id === "mounting"),
      missing: result.missing.map(({ what }) => what),
      notes: result.notes,
    };
  };

  it("takes the price of the roof", () => {
    expect(mounting("trapezoid").line?.purchaseCents).toBe(70_00);
  });

  it("reckons with tiles if the roof has no price, and says so", () => {
    const { line: found, notes } = mounting("standingSeam");
    expect(found).toMatchObject({
      purchaseCents: 90_00,
      price: { assumed: true },
    });
    expect(notes).toHaveLength(1);
    expect(mounting(null).line?.price?.assumed).toBe(true);
  });

  it("never does so for shingles", () => {
    const { line: found, missing } = mounting("shingle");
    expect(found?.unitCents).toBeNull();
    expect(missing).toHaveLength(1);
  });
});

describe("price check", () => {
  const check = (input: Partial<CalculationInput>) =>
    calculate({ ...example, ...input }, context).priceCheck;

  it("tells tight from too low", () => {
    // 17 h: 2040 + 220 = 2260, + 20 % = 2712
    expect(check({ hours: 17 }).check).toMatchObject({
      light: "tight",
      words:
        "Knapp: Die Kosten sind gedeckt, bis zum Mindestpreis fehlen 60,50 €.",
    });
    // 24 h: 2880 + 220 = 3100
    expect(check({ hours: 24 }).check).toMatchObject({
      light: "bad",
      words:
        "Der Preis reicht nicht. Bis zu den eigenen Kosten fehlen 448,50 €.",
    });
  });

  it("asks for the hours", () => {
    expect(check({ hours: null, persons: null })).toEqual({
      check: null,
      missing: ["geplante Stunden", "Zahl der Personen"],
    });
  });

  it("counts a Montagepartner instead of own hours", () => {
    const result = check({
      hours: null,
      persons: null,
      partnerScope: "roof",
      partnerExtras: ["Transport", "Ohne Kabelbefestigung", "Anreise"],
    });
    // 500 + 50 - 20 + 100, and 100 extern
    expect(result.check).toMatchObject({
      ownCents: 0,
      externalCents: 730_00,
      costCents: 850_00,
    });
    expect(check({ partnerScope: "cable" }).missing).toEqual([
      "Preis des Montagepartners „Dachmontage und Kabel hinunter“",
    ]);
  });
});

describe("old prices", () => {
  it("are pointed out from the set age on", () => {
    const notes = (maxAgeDays: number | null) =>
      calculate(example, { ...context, maxAgeDays }).notes;
    expect(notes(45)).toEqual([]);
    expect(notes(44)).toContain(
      "Der Preis für „Mustermodul 400 W“ ist vom 15.01.2027."
    );
    expect(notes(null)).toEqual([]);
  });
});

describe("readCalculationInput", () => {
  it("reads typed text and drops what it does not know", () => {
    const { input, errors } = readCalculationInput({
      customerType: "company",
      variant: "labourOnly",
      handover: "ac",
      components: ["paneele", "rocket"],
      kwp: "9,8",
      modules: "24",
      roofType: "moon",
      articles: [
        { articleId: MODULE._id, quantity: "24" },
        { articleId: MODULE._id, quantity: "1" },
        { articleId: "x" },
      ],
      surcharges: [{ key: "cableDown", metres: "12,5" }, { key: "gone" }],
      effort: [{ key: "changeWork", cents: "250,00" }],
      kmPerDay: "60,5",
      days: "3",
      margins: { labour: "12,5", gone: 3 },
      lineMargins: { mounting: "0", "a b": "3" },
      externalCents: "100",
      tax: { rate: 0, reason: "reverseCharge" },
      kilometres: 9999,
    });
    expect(errors).toEqual({});
    expect(input).toMatchObject({
      customerType: "company",
      variant: "labourOnly",
      handover: "ac",
      components: ["paneele"],
      kwp: 9.8,
      modules: 24,
      roofType: null,
      articles: [{ articleId: MODULE._id, quantity: 24 }],
      surcharges: [{ key: "cableDown", metres: 12.5 }],
      effort: [{ key: "changeWork", cents: 250_00 }],
      kilometres: 181.5,
      margins: { labour: 12.5 },
      lineMargins: { mounting: 0 },
      externalCents: 100_00,
      tax: { rate: 0, reason: "reverseCharge" },
    });
  });

  it("names the fields it cannot read", () => {
    const { input, errors } = readCalculationInput({
      kwp: "viel",
      modules: "2,5",
      hours: "-3",
      effort: [{ key: "changeWork", cents: "abc" }],
    });
    expect(Object.keys(errors).sort()).toEqual([
      "effort.changeWork",
      "hours",
      "kwp",
      "modules",
    ]);
    expect(input.kwp).toBeNull();
  });

  it("makes an empty calculation out of anything else", () => {
    expect(readCalculationInput(null)).toEqual({
      input: { ...EMPTY_CALCULATION, days: null },
      errors: {},
    });
  });
});
