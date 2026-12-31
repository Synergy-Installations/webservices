import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import mongoose, { type Model } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { collectionsOfCompanies } from "../../utils/companyPlugin";

/**
 * Whose documents a model has. People and the companies themselves belong to
 * everyone; the code that reads them has to look after the rights itself.
 */
const EVERYONE = [
  // Of an account: which phone it uses, and signing in to the app.
  "AppDevice",
  "AppLoginCode",
  "BillingEvent",
  "Company",
  "Coupon",
  "OperationNote",
  "Plan",
  "User",
];

/**
 * Unique across all companies on purpose: ids nobody can guess, or the
 * company is part of the key already.
 */
const UNIQUE_FOR_ALL: Record<string, string> = {
  "Team.icsToken": "a secret, made at random",
};

// Reads a lot of files, which takes a while next to all the other tests.
vi.setConfig({ testTimeout: 60_000 });

const FOLDER = join(__dirname, "..");
const files = readdirSync(FOLDER).filter((name) => name.endsWith(".ts"));
const load = async () => {
  for (const file of files) await import(join(FOLDER, file));
  return Object.values(mongoose.models) as Model<any>[];
};

describe("models", () => {
  it("are all made with defineModel, which asks for the owner", () => {
    for (const file of files) {
      const text = readFileSync(join(FOLDER, file), "utf8");
      const made = Array.from(
        text.matchAll(
          /defineModel(?:<[\s\S]*?>)?\(\s*"(\w+)",\s*"(company|everyone)"/g
        )
      );
      expect(made.length, file).toBeGreaterThan(0);
      for (const [, name, owner] of made) {
        expect(owner, name).toBe(
          EVERYONE.includes(name) ? "everyone" : "company"
        );
      }
    }
  });

  it("have the company in every document, but for the shared ones", async () => {
    const models = await load();
    expect(models.length).toBeGreaterThanOrEqual(files.length);
    const owned = collectionsOfCompanies();
    for (const model of models) {
      const isShared = EVERYONE.includes(model.modelName);
      expect(!!model.schema.path("tenantId"), model.modelName).toBe(!isShared);
      expect(
        owned.includes(model.collection.collectionName),
        model.modelName
      ).toBe(!isShared);
    }
  });

  it("nothing is unique across companies by mistake", async () => {
    const found: string[] = [];
    for (const model of await load()) {
      if (EVERYONE.includes(model.modelName)) continue;
      for (const [keys, options] of model.schema.indexes()) {
        if (!options?.unique || "tenantId" in keys) continue;
        found.push(`${model.modelName}.${Object.keys(keys).join("+")}`);
      }
    }
    // Keys with the id of a document are as good as the company.
    const byDocument = (name: string) =>
      /Id\b/.test(name.split(".")[1].split("+")[0]);
    expect(found.filter((name) => !byDocument(name)).sort()).toEqual(
      Object.keys(UNIQUE_FOR_ALL).sort()
    );
  });
});
