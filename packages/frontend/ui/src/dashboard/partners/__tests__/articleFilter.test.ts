import { describe, expect, it } from "vitest";
import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { filterArticles, NO_FILTER, priceState } from "../articleFilter";

const TODAY = "2027-03-10";
const article = (
  name: string,
  asOf: string | null,
  change: Partial<StoredArticle> = {}
) =>
  ({
    _id: name,
    name,
    number: "X-1",
    goodsGroup: "modules",
    partnerId: null,
    active: true,
    price: asOf && { cents: 1, source: "Liste", assumed: false, asOf },
    ...change,
  }) as StoredArticle;

const ARTICLES = [
  article("Mustermodul 400", "2027-03-01"),
  article("Mustermodul 500", "2026-01-01"),
  article("Kabel", null, { goodsGroup: "cables" }),
  article("Altes Modul", "2027-03-01", { active: false }),
];
const names = (filter: Partial<typeof NO_FILTER>) =>
  filterArticles(ARTICLES, { ...NO_FILTER, ...filter }, TODAY, 180).map(
    ({ name }) => name
  );

describe("the list of articles", () => {
  it("is searched by every word", () => {
    expect(names({ search: "500 muster" })).toEqual(["Mustermodul 500"]);
    expect(names({ search: "x-1", goodsGroup: "cables" })).toEqual(["Kabel"]);
  });

  it("hides what is not sold any more", () => {
    expect(names({})).not.toContain("Altes Modul");
    expect(names({ withInactive: true })).toContain("Altes Modul");
  });

  it("points out old and missing prices", () => {
    expect(names({ onlyOld: true })).toEqual(["Mustermodul 500", "Kabel"]);
    expect(
      priceState(
        article("A", "2027-03-01", {
          price: { cents: 1, source: "x", assumed: true, asOf: "2027-03-01" },
        }),
        TODAY,
        180
      )
    ).toBe("assumed");
  });
});
