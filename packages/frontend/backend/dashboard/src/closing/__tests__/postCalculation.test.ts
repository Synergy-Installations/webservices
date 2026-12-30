import { describe, expect, it } from "vitest";
import { EMPTY_CALCULATION } from "../../offers/calculation";
import {
  CalculationValues,
  EMPTY_VALUES,
} from "../../offers/calculationValues";
import { exampleLine } from "../../offers/__tests__/exampleOffer";
import { postCalculation } from "../postCalculation";

const FROM = { source: "Musterwerte", assumed: false, asOf: "2027-01-01" };
const VALUES: CalculationValues = {
  ...EMPTY_VALUES,
  check: { hourCents: 50_00, reservePercent: 10 },
  running: { km: 1_00 },
  provenance: { check: FROM, running: { ...FROM, assumed: true } },
};
const module = exampleLine({
  id: "modules",
  group: "material",
  description: "Module",
  type: "Musterwerk 400 W",
  quantity: 10,
  unit: "piece",
  unitCents: 100_00,
  purchaseCents: 80_00,
  price: FROM,
});
const content = {
  lines: [
    module,
    exampleLine({ quantity: 1, unit: "flat", unitCents: 1_000_00 }),
  ],
  tax: { rate: 20 as const },
  calculation: { ...EMPTY_CALCULATION, hours: 8, persons: 2, kilometres: 100 },
};
const work = {
  hours: { regular: 18, extra: 2, total: 20 },
  km: 120,
  days: ["2027-02-01"],
  material: {
    total: 1,
    missing: 0,
    installed: [
      {
        lineId: "m1",
        articleId: null,
        name: "Musterwerk 400 W",
        unit: "piece" as const,
        planned: 10,
        installed: 12,
      },
    ],
  },
};

describe("postCalculation", () => {
  it("counts by hand", () => {
    const result = postCalculation({
      content,
      billedCents: 2_200_00,
      work,
      values: VALUES,
      articlePrices: new Map(),
    });
    // Planned: 16 h × 50 + 100 km × 1 + 10 × 80 = 1.700 €.
    expect(result.plannedCents).toBe(1_700_00);
    // Really: 20 h × 50 + 120 km × 1 + 12 × 80 = 2.080 €.
    expect(result.costCents).toBe(2_080_00);
    expect(result).toMatchObject({
      offeredCents: 2_000_00,
      restCents: 120_00,
      restPercent: 5.5,
      missing: [],
    });
    expect(result.rows.map(({ key, assumed }) => [key, assumed])).toEqual([
      ["hours", false],
      ["km", true],
      ["material", false],
    ]);
  });

  it("names what it does not know instead of guessing", () => {
    const result = postCalculation({
      content,
      billedCents: 2_000_00,
      work: {
        ...work,
        days: [],
        material: {
          ...work.material,
          installed: [
            { ...work.material.installed[0], name: "Unbekannt", unit: "piece" },
          ],
        },
      },
      values: EMPTY_VALUES,
      articlePrices: new Map(),
    });
    expect(result.missing).toEqual([
      "Stunden und Kilometer unter „Vor Ort“",
      "Stundensatz bei „Partner & Preise“",
      "Preis je km bei „Partner & Preise“",
      "Einkaufspreis von 1 Material",
    ]);
    expect(result.costCents).toBe(0);
  });

  it("takes the price of the article for material that was not offered", () => {
    const articleId = "d".repeat(24);
    const result = postCalculation({
      content: { ...content, calculation: null },
      billedCents: 2_000_00,
      work: {
        ...work,
        material: {
          ...work.material,
          installed: [
            {
              ...work.material.installed[0],
              name: "Neu",
              articleId,
              installed: 3,
            },
          ],
        },
      },
      values: VALUES,
      articlePrices: new Map([[articleId, { cents: 10_00, ...FROM }]]),
    });
    const material = result.rows.find(({ key }) => key === "material");
    expect(material?.actualCents).toBe(30_00);
  });
});
