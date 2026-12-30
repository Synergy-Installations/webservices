import { describe, expect, it } from "vitest";
import { resolveFeatures } from "../../platform/features";
import { openGoals } from "../adviserStore";
import { isExpired, parseFunding, publicFunding } from "../funding";

const TODAY = "2027-02-01";
const entry = {
  agency: "Musterstelle",
  audience: "Privatpersonen",
  measure: "Muster-Maßnahme",
  amount: "bis 1.000 Euro",
  requirements: "",
  combinable: "",
  link: "https://example.com/foerderung",
  validUntil: "2027-02-01",
  asOf: "2027-01-15",
  products: ["storage"],
  released: true,
};

describe("funding list", () => {
  it("takes a complete entry", () => {
    expect(parseFunding(entry, TODAY)).toEqual({ value: entry });
  });

  it("asks for source and date", () => {
    const result = parseFunding(
      { ...entry, link: "example.com", asOf: "2027-03-01", products: [] },
      TODAY
    );
    expect(Object.keys("errors" in result ? result.errors : {})).toEqual([
      "link",
      "asOf",
      "products",
    ]);
  });

  it("starts unreleased", () => {
    const { released: _released, ...rest } = entry;
    expect(parseFunding(rest, TODAY)).toMatchObject({
      value: { released: false },
    });
  });

  it("disappears by itself after the last day", () => {
    expect(isExpired(entry, "2027-02-01")).toBe(false);
    expect(isExpired(entry, "2027-02-02")).toBe(true);
    expect(isExpired({ validUntil: null }, "2099-01-01")).toBe(false);
  });

  it("shows the website only what is released and current", () => {
    const parsed = parseFunding(entry, TODAY);
    if ("errors" in parsed) throw new Error("No valid entry");
    const stored = { ...parsed.value, _id: "1", tenantId: "x" };
    const shown = publicFunding(
      [
        stored,
        { ...stored, _id: "2", released: false },
        { ...stored, _id: "3", validUntil: "2027-01-31" },
      ],
      TODAY
    );
    expect(shown.map(({ id }) => id)).toEqual(["1"]);
    expect(shown[0]).not.toHaveProperty("released");
    expect(shown[0]).not.toHaveProperty("tenantId");
  });
});

describe("what is open", () => {
  it("is nothing while the Berater is off, as delivered", () => {
    expect(openGoals(resolveFeatures(null))).toEqual([]);
    const only = { adviserStorage: { on: true } };
    expect(openGoals(resolveFeatures(only))).toEqual([]);
  });

  it("follows the switches", () => {
    const features = resolveFeatures({
      adviser: { on: true },
      adviserStorage: { on: true },
    });
    expect(openGoals(features)).toEqual(["storage", "pv"]);
  });
});
