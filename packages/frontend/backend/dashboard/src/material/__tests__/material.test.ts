import { describe, expect, it } from "vitest";
import {
  MAX_EARLIER_PRICES,
  parseArticle,
  parsePurchasePrice,
  withoutPrices,
  withPrice,
} from "../article";
import { parseMaterialLine, parseMaterialLines } from "../billOfMaterials";
import { isKeyOf, knownKeys, UNITS } from "../groups";
import { parsePartner, withoutOfficeFields } from "../partner";

const ID = "64b7f0c2a1b2c3d4e5f60718";
const TODAY = "2027-01-04";
const FROM_LIST = {
  source: "Musterpreisliste",
  assumed: false,
  asOf: "2027-01-03",
};

const PARTNER = {
  kind: "dealer",
  name: "Muster Solarhandel",
  goodsGroups: ["modules", "inverters"],
  requestChannel: "email",
  contactName: "Maria Muster",
  email: "verkauf@example.com",
  phone: "",
  link: "www.example.com",
  note: "",
  reliability: "good",
  active: true,
};

const ARTICLE = {
  number: "M-100",
  name: "Mustermodul 400 W",
  group: "material",
  goodsGroup: "modules",
  unit: "piece",
  partnerId: ID,
  roofTypes: [],
  active: true,
};

describe("groups", () => {
  it("does not take inherited names for keys", () => {
    expect(isKeyOf(UNITS, "kwp")).toBe(true);
    expect(isKeyOf(UNITS, "toString")).toBe(false);
    expect(knownKeys(UNITS, ["km", "x", "piece", "km"])).toEqual([
      "piece",
      "km",
    ]);
    expect(knownKeys(UNITS, "km")).toEqual([]);
  });
});

describe("parsePartner", () => {
  it("keeps what was entered", () => {
    expect(parsePartner({ ...PARTNER, name: " Muster Solarhandel " })).toEqual({
      value: PARTNER,
    });
  });

  it("does not need a judgement", () => {
    expect(parsePartner({ ...PARTNER, reliability: "" })).toMatchObject({
      value: { reliability: null },
    });
  });

  it.each([
    ["name", { name: " " }],
    ["name", { name: "x".repeat(161) }],
    ["kind", { kind: "customer" }],
    ["requestChannel", { requestChannel: "fax" }],
    ["email", { email: "verkauf" }],
    ["email", { email: "" }],
    ["link", { link: "javascript:alert(1)" }],
    ["reliability", { reliability: "great" }],
  ])("says what is wrong with %s", (field, changes) => {
    expect(parsePartner({ ...PARTNER, ...changes })).toEqual({
      errors: { [field]: expect.any(String) },
    });
  });

  it("needs no e-mail address for a portal", () => {
    expect(
      parsePartner({ ...PARTNER, requestChannel: "portal", email: "" })
    ).toHaveProperty("value");
  });

  it("keeps note and judgement in the office", () => {
    const partner = { ...PARTNER, note: "Intern" };
    const shown = withoutOfficeFields(partner);
    expect(shown).not.toHaveProperty("note");
    expect(shown).not.toHaveProperty("reliability");
    expect(shown.name).toBe(PARTNER.name);
    expect(partner.note).toBe("Intern");
  });
});

describe("parseArticle", () => {
  it("keeps what was entered", () => {
    expect(parseArticle({ ...ARTICLE, price: 1 })).toEqual({ value: ARTICLE });
    expect(
      parseArticle({ ...ARTICLE, partnerId: "", roofTypes: ["tile", "x"] })
    ).toMatchObject({ value: { partnerId: null, roofTypes: ["tile"] } });
  });

  it.each([
    ["name", { name: "" }],
    ["number", { number: "x".repeat(81) }],
    ["group", { group: "Material" }],
    ["goodsGroup", { goodsGroup: undefined }],
    ["unit", { unit: "Liter" }],
    ["partnerId", { partnerId: { $ne: null } }],
  ])("says what is wrong with %s", (field, changes) => {
    expect(parseArticle({ ...ARTICLE, ...changes })).toEqual({
      errors: { [field]: expect.any(String) },
    });
  });
});

describe("purchase prices", () => {
  it("need a source", () => {
    expect(
      parsePurchasePrice({ amount: "100,00", ...FROM_LIST }, TODAY)
    ).toEqual({ value: { cents: 10_000, ...FROM_LIST } });
    expect(parsePurchasePrice({ cents: 0, ...FROM_LIST }, TODAY)).toEqual({
      value: { cents: 0, ...FROM_LIST },
    });
    for (const wrong of [
      { amount: "100,00" },
      { ...FROM_LIST },
      { amount: "viel", ...FROM_LIST },
      { amount: "-5", ...FROM_LIST },
      { cents: 1.5, ...FROM_LIST },
    ]) {
      expect(parsePurchasePrice(wrong, TODAY)).toEqual({
        error: expect.any(String),
      });
    }
  });

  it("keep the earlier ones", () => {
    const old = { cents: 10_000, ...FROM_LIST };
    const next = { cents: 11_000, ...FROM_LIST, asOf: "2027-01-04" };
    const first = withPrice({ price: null, earlierPrices: [] }, old)!;
    expect(first).toEqual({ price: old, earlierPrices: [] });
    expect(withPrice(first, next)).toEqual({
      price: next,
      earlierPrices: [old],
    });
    // The same price confirmed later is a new entry, the same entry is not.
    expect(withPrice(first, { ...old })).toBeNull();
    expect(withPrice(first, { ...old, asOf: "2027-01-04" })).not.toBeNull();
  });

  it("do not pile up without end", () => {
    const earlierPrices = Array.from({ length: MAX_EARLIER_PRICES }, () => ({
      cents: 1,
      ...FROM_LIST,
    }));
    const next = withPrice(
      { price: { cents: 2, ...FROM_LIST }, earlierPrices },
      { cents: 3, ...FROM_LIST }
    )!;
    expect(next.earlierPrices).toHaveLength(MAX_EARLIER_PRICES);
    expect(next.earlierPrices[0].cents).toBe(2);
  });

  it("are not in what others see", () => {
    const shown = withoutPrices({
      ...ARTICLE,
      price: { cents: 1, ...FROM_LIST },
      earlierPrices: [],
    });
    expect(Object.keys(shown).sort()).toEqual(
      Object.keys(ARTICLE)
        .filter((key) => key !== "partnerId")
        .sort()
    );
  });
});

describe("material lines", () => {
  const LINE = {
    articleId: ID,
    name: "Mustermodul 400 W",
    quantity: 24,
    unit: "piece",
    source: "Von Hand",
    assumed: false,
    asOf: "2027-01-04",
  };

  it("take an article or free text", () => {
    expect(parseMaterialLine(LINE, TODAY)).toEqual({ value: LINE });
    expect(
      parseMaterialLine(
        { ...LINE, articleId: null, quantity: "12,5", unit: "metre" },
        TODAY
      )
    ).toEqual({
      value: { ...LINE, articleId: null, quantity: 12.5, unit: "metre" },
    });
  });

  it.each([
    [{ name: "" }],
    [{ quantity: 0 }],
    [{ quantity: "viele" }],
    [{ quantity: -1 }],
    [{ quantity: 0.0001 }],
    [{ unit: "Palette" }],
    [{ articleId: "x" }],
    [{ source: "" }],
  ])("refuse %j", (changes) => {
    expect(parseMaterialLine({ ...LINE, ...changes }, TODAY)).toEqual({
      error: expect.any(String),
    });
  });

  it("say which line is wrong", () => {
    expect(parseMaterialLines([LINE, { ...LINE, name: "" }], TODAY)).toEqual({
      error: "Zeile 2: Bitte eintragen, was gebraucht wird.",
    });
    expect(parseMaterialLines([LINE], TODAY)).toEqual({ value: [LINE] });
    expect(parseMaterialLines("x", TODAY)).toHaveProperty("error");
    expect(
      parseMaterialLines(
        Array.from({ length: 301 }, () => LINE),
        TODAY
      )
    ).toHaveProperty("error");
  });
});
