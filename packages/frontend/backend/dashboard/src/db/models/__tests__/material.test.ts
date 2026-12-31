import { Schema, Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { runAsCompany } from "../../../platform/companyContext";
import { newDraft, personAuthor } from "../../../platform/release";
import { releaseSchema } from "../../utils/platformSchemas";
import { defineModel } from "../../utils/defineModel";
import Article from "../article";
import BillOfMaterials from "../billOfMaterials";
import Partner from "../partner";

const FROM_LIST = {
  source: "Musterpreisliste",
  assumed: false,
  asOf: "2027-01-03",
};

const wrong = (document: { validateSync(): unknown }): string[] =>
  Object.keys(
    (document.validateSync() as { errors?: object } | undefined)?.errors ?? {}
  );

describe("Partner", () => {
  it("belongs to the company and starts active", async () => {
    const partner = await runAsCompany(
      "synergie",
      () =>
        new Partner({
          kind: "dealer",
          name: "Muster Solarhandel",
          requestChannel: "portal",
        })
    );
    expect(wrong(partner)).toEqual([]);
    expect(partner).toMatchObject({
      tenantId: "synergie",
      active: true,
      reliability: null,
    });
  });
});

describe("Article", () => {
  const article = (price: unknown) =>
    new Article({
      name: "Mustermodul",
      group: "material",
      goodsGroup: "modules",
      unit: "piece",
      price,
    });

  it("stores no price without a source", () => {
    expect(wrong(article(null))).toEqual([]);
    expect(wrong(article({ cents: 10_000, ...FROM_LIST }))).toEqual([]);
    expect(wrong(article({ cents: 10_000 }))).toEqual(
      expect.arrayContaining(["price.source", "price.assumed", "price.asOf"])
    );
    expect(wrong(article({ cents: 99.5, ...FROM_LIST }))).toContain(
      "price.cents"
    );
  });

  it("has each number once per dealer", () => {
    expect(Article.schema.indexes()).toContainEqual([
      { tenantId: 1, partnerId: 1, number: 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });
});

describe("BillOfMaterials", () => {
  it("is there once per Anfrage and every line has a source", () => {
    expect(BillOfMaterials.schema.indexes()).toContainEqual([
      { submitId: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    const list = (line: object) =>
      new BillOfMaterials({
        submitId: new Types.ObjectId(),
        lines: [{ name: "Kabel", quantity: 25, unit: "metre", ...line }],
      });
    expect(wrong(list(FROM_LIST))).toEqual([]);
    expect(wrong(list({}))).toContain("lines.0.source");
    // Quantities only: nobody can store a price here by mistake.
    expect(
      list({ ...FROM_LIST, cents: 1 }).toObject().lines[0]
    ).not.toHaveProperty("cents");
  });
});

describe("releaseSchema", () => {
  const Paper = defineModel(
    "PaperForTest",
    "company",
    new Schema({ release: { type: releaseSchema, required: true } })
  );

  it("stores what release.ts works with", () => {
    const draft = newDraft(personAuthor({ dbUserId: "anna" }));
    const paper = new Paper({ release: draft });
    expect(wrong(paper)).toEqual([]);
    expect(paper.toObject().release).toEqual(draft);
    expect(
      wrong(new Paper({ release: { ...draft, state: "done" } }))
    ).toContain("release.state");
  });
});
