import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Model, Schema } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { DATA_AREAS } from "../dataAreas";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
// Loads every model, which takes a while next to all the other tests.
vi.setConfig({ testTimeout: 60_000 });

const FOLDER = join(__dirname, "../../db/models");
/** Not of one company: people, the companies, the price list. */
const EVERYONE = [
  // Of an account, not of a company; they go with the account.
  "AppDevice",
  "AppLoginCode",
  "BillingEvent",
  "Company",
  "Coupon",
  // Only counts, and by itself gone after 30 days.
  "OperationNote",
  "Plan",
  "User",
];

const loadModels = async (): Promise<Model<any>[]> => {
  const models: Model<any>[] = [];
  for (const file of readdirSync(FOLDER)) {
    if (!file.endsWith(".ts")) continue;
    models.push((await import(join(FOLDER, file))).default);
  }
  return models;
};

/** Every path of a schema with dots, through lists and parts. */
const pathsOf = (schema: Schema, start = ""): string[] =>
  Object.keys(schema.paths).flatMap((key) => {
    const type = schema.paths[key] as any;
    const inner = type.schema ?? type.caster?.schema;
    const path = `${start}${key}`;
    return inner ? [path, ...pathsOf(inner, `${path}.`)] : [path];
  });

const isMixed = (schema: Schema, path: string): boolean => {
  const parts = path.split(".");
  return parts.some((_, index) => {
    const type = schema.path(parts.slice(0, index + 1).join(".")) as any;
    return (
      type?.instance === "Mixed" ||
      (type?.instance === "Array" && !type.schema && index < parts.length - 1)
    );
  });
};

const byName = new Map(DATA_AREAS.map((area) => [area.name, area]));

describe("what a company has", () => {
  it("is in the list, each collection once: add a new one there", async () => {
    const models = (await loadModels()).filter(
      ({ modelName }) => !EVERYONE.includes(modelName)
    );
    const listed = DATA_AREAS.flatMap((area) =>
      area.models.map(({ modelName }) => modelName)
    );
    expect([...listed].sort()).toEqual(
      models.map(({ modelName }) => modelName).sort()
    );
    expect(byName.size).toBe(DATA_AREAS.length);
    for (const { models: own } of DATA_AREAS) {
      const collections = new Set(
        own.map(({ collection }) => collection.collectionName)
      );
      expect(collections.size, own[0].modelName).toBe(1);
    }
  });

  it("names only fields that exist", () => {
    for (const { name, models, export: taken } of DATA_AREAS) {
      if ("not" in taken || taken.records) continue;
      const [{ schema }] = models;
      const known = new Set([...pathsOf(schema), "createdAt", "updatedAt"]);
      for (const path of [
        ...taken.columns.map(([column]) => column),
        ...(taken.without ?? []),
      ]) {
        const isKnown =
          known.has(path) ||
          Array.from(known).some((entry) => entry.startsWith(`${path}.`)) ||
          isMixed(schema, path);
        expect(isKnown, `${name}: ${path}`).toBe(true);
      }
    }
  });

  it("goes without keys, secret addresses and ids of other services", () => {
    /** Looks like one and is none: text somebody wrote, or our own word. */
    const FINE = [
      "Angefordertes.originKey",
      "Dateien in Ordnern.requestId",
      "Montagetermine.documentsUrl",
      "Projekte.services.key",
      "Angebote.content.services.key",
      "Montagetermine.effort.services.work.key",
      "Unterlagen.services.key",
      "Schritte.templateKey",
      "Vorlagen.key",
      "Vorlagen.steps.key",
      "Projektabschlüsse.decisions.key",
      "Änderungsprotokoll.changes.key",
      "Frühere Einstellungen.changes.key",
      "Einstellungen.standardKey",
      "Belegte Tage der Teams.dateKey",
      "Belegte Tage der Geräte.dateKey",
      "Abo.terms.url",
      "Was Abläufe getan haben.deeds.key",
      "Verbrauch der Texterkennung.cacheReadTokens",
      "Verbrauch der Texterkennung.cacheWriteTokens",
      "Verbrauch der Texterkennung.inputTokens",
      "Verbrauch der Texterkennung.outputTokens",
    ];
    const suspicious =
      /(token|secret|password|(^|\.)key|Key$|url$|clerk|stripe|customerId|subscriptionId|checkoutId|userAuthId|actor\.userId|invitedBy\.userId|decidedBy\.userId|requestId)/i;
    const found: string[] = [];
    for (const { name, models, export: taken } of DATA_AREAS) {
      if ("not" in taken || taken.records) continue;
      const without = [...(taken.without ?? []), "userAuthId"];
      for (const model of models) {
        for (const path of pathsOf(model.schema)) {
          if (!suspicious.test(path)) continue;
          if (without.some((left) => path === left || path.endsWith(left))) {
            continue;
          }
          found.push(`${name}.${path}`);
        }
      }
    }
    expect(found.sort()).toEqual([...FINE].sort());
  });

  it("takes every file along that has a place in a record", () => {
    /** Lists without a schema of their own. */
    const LOOSE: Record<string, string[]> = {
      Projekte: ["assets"],
      Schritte: ["assets"],
      Nachrichten: ["assets"],
      "Dateien in Ordnern": ["asset"],
      "Eigene Felder": ["values.x"],
    };
    /** Only names of files that are somewhere else. */
    const NO_FILES = ["Geöffnete Dateien"];
    /** Not handed over yet: only who uploaded it knows of it. */
    const NOT_THEIRS = ["Angefordertes: drafts"];
    for (const { name, models, export: taken } of DATA_AREAS) {
      if ("not" in taken || taken.records || NO_FILES.includes(name)) continue;
      const places = [
        ...pathsOf(models[0].schema)
          .filter((path) => path.endsWith("filePath"))
          .map((path) => path.replace(/\.?filePath$/, ""))
          .filter((path) => !NOT_THEIRS.includes(`${name}: ${path}`)),
        ...(LOOSE[name] ?? []),
      ];
      expect(!!taken.files, name).toBe(places.length > 0);
      for (const place of places) {
        const record = place
          .split(".")
          .reduceRight<unknown>(
            (inner, part) => ({ [part]: inner }),
            [{ name: "Plan.pdf", filePath: "/user-upload/x/plan.pdf" }]
          ) as Record<string, unknown>;
        expect(
          taken.files!(record).map(({ filePath }) => filePath),
          `${name}: ${place}`
        ).toEqual(["/user-upload/x/plan.pdf"]);
      }
    }
  });

  it("goes in the end, but for what has to be kept", () => {
    expect(
      DATA_AREAS.filter(({ end }) => end !== "delete").map(({ name }) => name)
    ).toEqual([
      "Rechnungen",
      "Zahlungen",
      "Mahnungen",
      "Eingangsrechnungen",
      "Zähler für Rechnungsnummern",
      "Abo",
      "Rechnungen für das Abo",
      "Zustimmungen",
      "Dateien, die gelöscht werden",
    ]);
  });
});
