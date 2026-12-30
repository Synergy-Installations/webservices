import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Model } from "mongoose";
import { describe, expect, it } from "vitest";
import { SUBMIT_DELETION_STEPS } from "../submitDeletion";

/** Stays on purpose: who changed what is still to be found afterwards. */
const KEPT = ["AuditLog"];

describe("SUBMIT_DELETION_STEPS", () => {
  it("has every collection that belongs to an Anfrage", async () => {
    const folder = join(__dirname, "../../db/models");
    const names = readdirSync(folder)
      .filter((file) => file.endsWith(".ts"))
      .map((file) => file.slice(0, -3));
    const withSubmitId: string[] = [];
    for (const name of names) {
      const { default: model } = (await import(
        `../../db/models/${name}.ts`
      )) as { default?: Model<any> };
      if (model?.schema?.path("submitId")) withSubmitId.push(model.modelName);
    }
    expect(withSubmitId).toContain("Step");
    // Missing one? Add it to `<area>/submitDeletion.ts` with deleteBy(Model).
    const registered = SUBMIT_DELETION_STEPS.map((step) => step.model);
    expect(
      withSubmitId.filter((name) => ![...registered, ...KEPT].includes(name))
    ).toEqual([]);
    expect(new Set(registered).size).toBe(registered.length);
  });
});
