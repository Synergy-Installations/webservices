import { describe, expect, it } from "vitest";
import type { Offer } from "../../offers/offer";
import { shippedService } from "../../services/shipped";
import { parseMaterialLine } from "../billOfMaterials";
import { goodsGroups } from "../groups";
import { linesFromOffer } from "../linesFromOffer";
import {
  FOR_THE_PROJECT,
  materialParts,
  usualMaterial,
} from "../serviceMaterial";

const WALLBOX = shippedService("wallbox");
const KLIMA = shippedService("klima");
const SERVICES = [WALLBOX, KLIMA].map(({ key, name }) => ({ key, name }));
const TODAY = "2027-03-10";

describe("what a service usually needs", () => {
  it("names material only, with the quantity where it is known", () => {
    const usual = usualMaterial(WALLBOX, undefined, 2);
    expect(usual).toContainEqual({
      name: "Wallbox",
      unit: "piece",
      quantity: 2,
    });
    // Somebody has to measure the cable.
    expect(usual).toContainEqual({
      name: "Zuleitung",
      unit: "metre",
      quantity: null,
    });
    expect(usual.map(({ name }) => name)).not.toContain(
      "Wallbox montieren und anschließen"
    );
    expect(JSON.stringify(usual)).not.toMatch(/cents|hours/);
  });

  it("takes what the company saved", () => {
    const usual = usualMaterial(
      KLIMA,
      {
        klima: {
          provenance: null,
          positions: [
            {
              id: "eigenes",
              name: "Eigene Halterung",
              group: "material",
              unit: "piece",
              cents: 100_00,
              hours: null,
              goods: null,
              usual: true,
            },
          ],
        },
      },
      null
    );
    expect(usual).toEqual([
      { name: "Eigene Halterung", unit: "piece", quantity: 1 },
    ]);
  });
});

describe("a list with services", () => {
  const line = (name: string, service?: string) => ({
    name,
    ...(service === undefined ? {} : { service }),
  });

  it("stands under them, what belongs to none of them at the end", () => {
    const parts = materialParts(
      [
        line("Kabelkanal"),
        line("Klimagerät", "klima"),
        line("Wallbox", "wallbox"),
        line("Schrauben", "gibt-es-nicht"),
      ],
      SERVICES
    );
    expect(
      parts.map(({ name, lines }) => [name, lines.map((entry) => entry.name)])
    ).toEqual([
      [WALLBOX.name, ["Wallbox"]],
      [KLIMA.name, ["Klimagerät"]],
      [FOR_THE_PROJECT, ["Kabelkanal", "Schrauben"]],
    ]);
  });

  it("has no headings with one service or without any", () => {
    const lines = [line("A"), line("B", "klima")];
    expect(materialParts(lines)).toEqual([{ key: "", name: "", lines }]);
    expect(materialParts(lines, SERVICES.slice(1))).toHaveLength(1);
    expect(materialParts([line("A")], SERVICES)).toHaveLength(1);
  });

  it("keeps the service of a line, and nothing that is none", () => {
    const read = (service: unknown) => {
      const result = parseMaterialLine(
        {
          name: "Kabel",
          quantity: 3,
          unit: "metre",
          source: "von Hand",
          assumed: false,
          asOf: TODAY,
          ...(service === undefined ? {} : { service }),
        },
        TODAY
      );
      return "value" in result ? result.value : null;
    };
    expect(read("klima")).toMatchObject({ service: "klima" });
    expect(read({ $ne: 1 })).toMatchObject({ service: "" });
    expect(read(undefined)).not.toHaveProperty("service");
  });

  it("comes out of the offer", () => {
    const offerLine = {
      id: "s:klima:p:geraet",
      group: "material",
      description: "Klimaanlage",
      type: "",
      quantity: 1,
      unit: "piece",
      optional: false,
      unitCents: null,
      articleId: null,
      purchaseCents: null,
      markupPercent: null,
      price: null,
      fromClaude: false,
    };
    const offer = {
      number: "2027-001",
      release: { version: 1 },
      answer: null,
      content: {
        lines: [
          { ...offerLine, service: "klima" },
          { ...offerLine, id: "x" },
        ],
      },
    } as unknown as Offer;
    const lines = linesFromOffer(offer, TODAY);
    expect(lines[0].service).toBe("klima");
    expect(lines[1]).not.toHaveProperty("service");
  });
});

describe("the goods", () => {
  it("has the new kinds only with services, or where one is in use", () => {
    expect(goodsGroups(false)).not.toHaveProperty("airConditioners");
    expect(goodsGroups(true)).toMatchObject({
      airConditioners: "Klimageräte",
      refrigerantLines: "Kältemittelleitungen",
      electrical: "Elektromaterial",
    });
    expect(goodsGroups(false, ["electrical"])).toHaveProperty("electrical");
  });
});
