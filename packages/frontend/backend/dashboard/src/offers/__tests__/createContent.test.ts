import { describe, expect, it } from "vitest";
import { linesFromOffer } from "../../material/linesFromOffer";
import { EMPTY_PV_PLAN, newPvArea } from "../../pvConfigurator/plan";
import { EMPTY_CALCULATION } from "../calculation";
import { changedByHand, mergeCalculated, textsFor } from "../createContent";
import { prefillCalculation, recipientOf } from "../prefill";
import { exampleContent, exampleLine, exampleOffer } from "./exampleOffer";

const form = (uid: string, selected: object) => ({
  [uid]: { uid, selected },
});
const submit = (...forms: object[]) => ({
  title: "PV-Anlage",
  data: { page: { form: Object.assign({}, ...forms) } },
});

describe("prefillCalculation", () => {
  it("reads the answers of the Fragebogen", () => {
    expect(
      prefillCalculation(
        submit(
          form("interested-products-schnittstelle", {
            selectedOptions: ["AC-Installation"],
          }),
          form("interested-products-komponenten-cards", {
            selectedOptions: ["Paneele", "Speicher"],
          }),
          form("interested-products-range-2", { selectedValue: "9,8" }),
          form("interested-products-paneele-count", { inputValue: "24" }),
          form("interested-products-dachtyp", { selectedOptions: ["Ziegel"] })
        )
      )
    ).toEqual({
      ...EMPTY_CALCULATION,
      handover: "ac",
      components: ["paneele", "speicher"],
      kwp: 9.8,
      modules: 24,
      roofType: "tile",
      electrical: true,
    });
  });

  it("reads the plan of the PV-Konfigurator", () => {
    const pvPlan = {
      ...EMPTY_PV_PLAN,
      situation: "business",
      areas: [
        {
          ...newPvArea("1", "flat"),
          mode: "modules",
          moduleCount: 20,
          moduleWp: 400,
        },
      ],
      size: { kwp: 8, storageKwh: 0 },
    };
    expect(
      prefillCalculation(
        submit(form("project-pv-plan-configurator", { pvPlan }))
      )
    ).toMatchObject({
      customerType: "company",
      kwp: 8,
      modules: 20,
      roofType: "flat",
    });
  });

  it("leaves open what is not said or not clear", () => {
    expect(prefillCalculation({ title: "x", data: {} })).toEqual(
      EMPTY_CALCULATION
    );
    expect(
      prefillCalculation(
        submit(
          form("interested-products-dachtyp", {
            selectedOptions: ["Ziegel", "Flachdach"],
          })
        )
      ).roofType
    ).toBeNull();
  });
});

describe("recipientOf", () => {
  it("has name and address, and never the title as a name", () => {
    expect(
      recipientOf(
        submit(
          form("submit-form-name", { inputValue: "Maria Muster" }),
          form("submit-form-textarea-address", {
            inputValue: "Musterstraße 1, 1000 Musterstadt",
          })
        )
      )
    ).toBe("Maria Muster\nMusterstraße 1\n1000 Musterstadt");
    expect(recipientOf({ title: "PV-Anlage", data: {} })).toBe("");
  });
});

describe("textsFor", () => {
  it("says what is in it and what is not", () => {
    const texts = textsFor({
      ...EMPTY_CALCULATION,
      variant: "labourOnly",
      handover: "wechselrichter",
      kwp: 9.8,
      roofType: "tile",
      surcharges: [{ key: "cableDown", metres: 12 }],
    });
    expect(texts.service).toBe(
      "Montage der Anlage bis einschließlich Wechselrichter"
    );
    expect(texts.excluded).toBe("Elektroinstallation (AC)\nMaterial");
    expect(texts.assumptions).toBe(
      "Größe der Anlage: 9,8 kWp\nDachart: Ziegel\nKabelweg: bis 12 m"
    );
  });
});

describe("calculating again", () => {
  const made = [
    exampleLine({ id: "article:1", group: "material" }),
    exampleLine({ id: "mounting", unitCents: 200_00 }),
  ];
  it("replaces its own lines and keeps those of the office", () => {
    const before = [
      exampleLine({ id: "mounting", optional: true }),
      exampleLine({ id: "gone" }),
      exampleLine({ id: "hand:1" }),
    ];
    expect(
      mergeCalculated(before, made).map(({ id, optional, unitCents }) => [
        id,
        optional,
        unitCents,
      ])
    ).toEqual([
      ["article:1", false, 103_67],
      ["mounting", true, 200_00],
      ["hand:1", false, 103_67],
    ]);
  });
  it("knows which of them were changed", () => {
    expect(
      changedByHand([exampleLine({ id: "mounting" }), exampleLine()], made)
    ).toHaveLength(2);
    expect(changedByHand(made, made)).toEqual([]);
  });
});

describe("linesFromOffer", () => {
  it("takes the material without prices, and nothing that is optional", () => {
    const line = exampleLine({
      group: "material",
      type: "Mustermodul",
      unit: "piece",
      quantity: 25,
    });
    const offer = exampleOffer("sent", {
      content: exampleContent({
        lines: [
          line,
          { ...line, id: "2", articleId: null, group: "smallParts" },
          { ...line, id: "3", optional: true },
          exampleLine({ id: "4" }),
        ],
      }),
    });
    expect(linesFromOffer(offer, "2027-03-10")).toEqual([
      {
        articleId: "a".repeat(24),
        name: "Mustermodul",
        quantity: 25,
        unit: "piece",
        source: "Angebot 2027-004",
        assumed: false,
        asOf: "2027-03-10",
      },
      expect.objectContaining({ articleId: null, assumed: true }),
    ]);
  });
});
