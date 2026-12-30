import { describe, expect, it } from "vitest";
import {
  calculate,
  CalculationInput,
  EMPTY_CALCULATION,
  readCalculationInput,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import { EMPTY_VALUES } from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  emptyContent,
  Offer,
  parseOfferContent,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  bodyOf,
  contentBodyOf,
  contentDraftOf,
  draftOf,
  editLine,
  lineDraftOf,
  moveLine,
  newHandLine,
  questionsAsMessage,
  readLine,
} from "../calculationDraft";
import { offerSeries } from "../offerSeries";
import { orderStep } from "../orderStep";
import { problemOf } from "../problem";
import { linesOfOffer } from "../requestLines";

const TODAY = "2027-03-10";
const ARTICLE = "a".repeat(24);
const LINE = {
  id: "article:x",
  group: "material" as const,
  description: "Module",
  type: "Mustermodul",
  quantity: 2.5,
  unit: "piece" as const,
  optional: false,
  unitCents: 120_00,
  articleId: null,
  purchaseCents: 100_00,
  markupPercent: 20,
  price: { source: "Liste", assumed: false, asOf: "2027-01-01" },
  fromClaude: true,
};

describe("the calculation while it is typed", () => {
  it("is read as it was stored", () => {
    const input: CalculationInput = {
      ...EMPTY_CALCULATION,
      kwp: 9.8,
      modules: 25,
      articles: [{ articleId: ARTICLE, quantity: null }],
      surcharges: [{ key: "cableDown", metres: 7.5 }],
      effort: [{ key: "complexLayout", cents: 250_00 }],
      margins: { material: 12.5 },
      kmPerDay: 40,
      days: 2,
      kilometres: 80,
      externalCents: 99_90,
    };
    expect(readCalculationInput(bodyOf(draftOf(input)))).toEqual({
      input,
      errors: {},
    });
  });

  it("says what is missing before anything is entered", () => {
    const { input } = readCalculationInput(
      bodyOf(draftOf({ ...EMPTY_CALCULATION, handover: "module" as never }))
    );
    expect(
      calculate(
        { ...input, components: ["paneele"] },
        { values: EMPTY_VALUES, articles: [], today: TODAY }
      ).missing.length
    ).toBeGreaterThan(0);
  });
});

describe("a line while it is edited", () => {
  it("is saved as it was", () => {
    const content = emptyContent({ validUntil: "2027-04-01", lines: [LINE] });
    expect(
      parseOfferContent(contentBodyOf(contentDraftOf(content)), TODAY)
    ).toEqual({ value: content });
  });

  it("counts as checked once somebody changed it", () => {
    const draft = lineDraftOf(LINE);
    expect(editLine(draft, { quantity: "3" }).fromClaude).toBe(false);
    expect(editLine(draft, { optional: true }).fromClaude).toBe(true);
  });

  it("follows the Aufschlag until a price is typed", () => {
    const draft = editLine(lineDraftOf(LINE), { markupPercent: "50" });
    expect(readLine(draft).unitCents).toBe(150_00);
    const typed = editLine(draft, { unitCents: "99,90" });
    expect(readLine(typed)).toMatchObject({
      unitCents: 99_90,
      markupPercent: null,
      price: null,
    });
    expect(readLine({ ...typed, unitCents: "viel" }).unitCents).toBeNull();
  });

  it("moves within its group only", () => {
    const lines = [
      newHandLine("1"),
      newHandLine("2", { group: "labour" }),
      newHandLine("3"),
    ];
    const ids = (moved: typeof lines) => moved.map(({ id }) => id.slice(-1));
    expect(ids(moveLine(lines, "hand:3", -1))).toEqual(["3", "2", "1"]);
    expect(ids(moveLine(lines, "hand:1", -1))).toEqual(["1", "2", "3"]);
    expect(ids(moveLine(lines, "hand:2", 1))).toEqual(["1", "2", "3"]);
  });
});

describe("the offers of an Anfrage", () => {
  const offer = (
    _id: string,
    seriesId: string,
    version: number,
    createdAt: string,
    accepted = false
  ) =>
    ({
      _id,
      seriesId,
      createdAt,
      release: { version },
      answer: accepted ? { accepted } : null,
    }) as Offer;

  it("are shown by their newest version, the accepted one first", () => {
    const series = offerSeries([
      offer("new", "b", 1, "2027-02-02"),
      offer("v1", "a", 1, "2027-01-01"),
      offer("v2", "a", 2, "2027-01-02", true),
    ]);
    expect(
      series.map(({ newest, older }) => [newest._id, older.map((o) => o._id)])
    ).toEqual([
      ["v2", ["v1"]],
      ["new", []],
    ]);
  });

  it("lead to „Auftragsannahme“ once, and only forwards", () => {
    const steps = [
      { _id: 1, title: "Angebot" },
      { _id: 2, title: "Auftragsannahme" },
      { _id: 3, title: "Montage" },
    ];
    expect(orderStep(steps, "1")).toEqual({
      current: "Angebot",
      next: { _id: "2", title: "Auftragsannahme" },
    });
    expect(orderStep(steps, null)?.next._id).toBe("2");
    expect(orderStep(steps, "2")).toBeNull();
    expect(orderStep(steps, "3")).toBeNull();
    expect(orderStep([{ _id: 1, title: "Planung" }], "1")).toBeNull();
  });
});

describe("other words", () => {
  it("asks dealers only for material", () => {
    const content = emptyContent({
      validUntil: TODAY,
      lines: [LINE, { ...LINE, id: "mounting", group: "labour" }],
    });
    expect(linesOfOffer({ content })).toEqual([
      {
        id: "article:x",
        articleId: null,
        name: "Mustermodul",
        quantity: 2.5,
        unit: "piece",
        group: "material",
      },
    ]);
    expect(linesOfOffer(null)).toEqual([]);
  });

  it("puts open questions into a message", () => {
    expect(questionsAsMessage(["Wie alt ist das Dach?", "Foto?"])).toContain(
      "1. Wie alt ist das Dach?\n2. Foto?"
    );
  });

  it("never shows technical answers", () => {
    expect(problemOf({ status: 409, data: { error: "Schon weg." } })).toEqual({
      message: "Schon weg.",
      fields: {},
    });
    for (const error of [
      { status: 500, data: { error: "Server error" } },
      { status: 403, data: { error: "Unauthorized or not enough rights" } },
      { status: "FETCH_ERROR" },
      undefined,
    ]) {
      expect(problemOf(error).message).not.toMatch(/error|unauthorized/i);
    }
    expect(
      problemOf({ status: 400, data: { fields: { name: "Fehlt." } } })
    ).toMatchObject({ fields: { name: "Fehlt." } });
  });
});
