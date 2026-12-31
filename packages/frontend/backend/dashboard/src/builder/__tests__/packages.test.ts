import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import CompanyModel from "../../db/models/company";
import CompanySetup from "../../db/models/companySetup";
import FeatureSettings from "../../db/models/featureSettings";
import MontageSettings from "../../db/models/settings";
import SettingsVersion from "../../db/models/settingsVersion";
import StepTemplate from "../../db/models/stepTemplate";
import StepTemplateSettings from "../../db/models/stepTemplateSettings";
import { clearCompanyCache } from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import {
  clearFeatureCache,
  readFeatures,
  saveFeatures,
} from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import {
  clearConfigCache,
  DEFAULT_MONTAGE_CONFIG,
  getConfig,
  saveConfig,
} from "../../scheduling/config";
import { applyPackage, applyStarter, makePackage } from "../packages";
import { replaceArea, saveSetup } from "../saveSetup";
import { readPackage } from "../setupPackage";
import type { SetupPart } from "../setupParts";
import { clearSetupCache, readStoredSetup } from "../setupStore";

const db = useMemoryDb([
  CompanyModel,
  CompanySetup,
  FeatureSettings,
  MontageSettings,
  SettingsVersion,
  StepTemplate,
  StepTemplateSettings,
]);
const PERSON = "0123456789abcdef01234567";
const actor = { dbUserId: PERSON, accessRights: ["all:*"] };
const FIRMA = "c0000000000000000000000a";
const inOperator = <T>(work: () => Promise<T>) =>
  runAsCompany(OPERATOR_ID, work);
const inFirma = <T>(work: () => Promise<T>) => runAsCompany(FIRMA, work);

const field = (id: string, label = id) => ({
  id,
  target: "project",
  type: "text",
  label,
});
const rule = (id: string) => ({
  id,
  name: id,
  isOn: true,
  trigger: { kind: "event", event: "submitCreated" },
  conditions: [],
  actions: [
    { kind: "notify", to: "person", personId: PERSON, text: "Schau nach" },
  ],
});
const on = (...keys: string[]) =>
  saveFeatures(
    Object.fromEntries(keys.map((key) => [key, { on: true, config: {} }]))
  );
const save = async (part: SetupPart, value: unknown) =>
  saveSetup(part, value, {
    version: (await readStoredSetup(part)).version,
    actor,
  });

beforeEach(async () => {
  db.clear();
  clearCompanyCache();
  for (const run of [inOperator, inFirma]) {
    await run(async () => {
      clearFeatureCache();
      clearSetupCache();
      clearConfigCache();
    });
  }
  await CompanyModel.create({
    _id: FIRMA,
    name: "Muster Montage",
    slug: "muster",
    kind: "subcontractor",
    state: "active",
  });
  await inOperator(async () => {
    await on("companies", "ownFields", "ownRoles", "automations");
    await saveFeatures({
      invoiceDrafts: {
        on: true,
        config: { numberPrefix: "SY", paymentDays: 30 },
      },
    });
    await saveConfig({
      ...DEFAULT_MONTAGE_CONFIG,
      bufferDays: 2,
      additionalNonWorkingDays: ["2027-08-02"],
    });
    await save("customFields", { fields: [field("dach", "Dach")] });
    await save("roles", {
      roles: [
        { id: "leitung", name: "Bauleitung", rights: ["all:submits"] },
        { id: "lager", name: "Lager", rights: [] },
      ],
    });
    await save("automations", { rules: [rule("neu")] });
  });
});

const packed = async () =>
  readPackage(
    // As a file: out and in again.
    JSON.parse(JSON.stringify(await inOperator(() => makePackage("Muster"))))
  )!;

describe("the setup as a file", () => {
  it("holds nothing about the company, its people and its numbers", async () => {
    const text = JSON.stringify(await packed());
    expect(Object.keys((await packed()).areas).sort()).toEqual(
      [
        ...["automations", "customFields", "features", "montage"],
        ...["roles", "templates"],
      ].sort()
    );
    expect(text).not.toContain(PERSON);
    // Its number prefix and its holidays.
    expect(text).not.toContain('"SY"');
    expect(text).not.toContain("2027-08-02");
    // What only the operator has.
    expect(text).not.toContain('"companies"');
  });

  it("comes into another company, and only there", async () => {
    const file = await packed();
    const seen = await inFirma(() =>
      applyPackage(file, actor, { isTry: true })
    );
    expect(
      seen.filter(({ changes }) => changes.length).map(({ area }) => area)
    ).toEqual(["features", "montage", "customFields", "roles", "automations"]);
    // Only a look.
    expect((await inFirma(() => readStoredSetup("roles"))).version).toBe(0);

    const parts = await inFirma(() => applyPackage(file, actor));
    expect(parts.filter(({ problem }) => problem)).toEqual([]);
    await inFirma(async () => {
      expect((await readStoredSetup("customFields")).value.fields).toHaveLength(
        1
      );
      const features = await readFeatures();
      expect(features.ownFields.active).toBe(true);
      expect(features.invoiceDrafts.config).toEqual({
        numberPrefix: "RE",
        paymentDays: 30,
      });
      const [incoming] = (await readStoredSetup("automations")).value.rules;
      expect(incoming.isOn).toBe(false);
      expect((await getConfig()).bufferDays).toBe(2);
    });
    // Once more: nothing left to do.
    const again = await inFirma(() => applyPackage(file, actor));
    expect(again.flatMap(({ changes }) => changes)).toEqual([]);
  });

  it("takes nothing away, and leaves roles and rules as they are", async () => {
    await inFirma(async () => {
      await on("ownFields", "ownRoles", "automations");
      await save("customFields", {
        fields: [field("zufahrt"), field("dach", "Unser Dach")],
      });
      await save("roles", {
        roles: [{ id: "chef", name: "bauleitung", rights: ["all:submits"] }],
      });
      await save("automations", { rules: [rule("neu"), rule("alt")] });
    });
    const file = await packed();
    await inFirma(() => applyPackage(file, actor));
    await inFirma(async () => {
      expect(
        (await readStoredSetup("customFields")).value.fields.map(
          ({ label }) => label
        )
      ).toEqual(["zufahrt", "Unser Dach"]);
      expect(
        (await readStoredSetup("roles")).value.roles.map(({ id, rights }) => [
          id,
          rights,
        ])
      ).toEqual([
        ["chef", ["all:submits"]],
        ["lager", []],
      ]);
      expect(
        (await readStoredSetup("automations")).value.rules.map(
          ({ id, isOn }) => [id, isOn]
        )
      ).toEqual([
        ["neu", true],
        ["alt", true],
      ]);
    });
  });

  it("only the chosen parts, and only what is switched on", async () => {
    const file = await packed();
    const parts = await inFirma(() =>
      applyPackage(file, actor, { areas: ["roles", "montage"] })
    );
    expect(parts.map(({ area, problem }) => [area, !!problem])).toEqual([
      ["montage", false],
      ["roles", true],
    ]);
  });

  it("nobody writes a rule into a file that mails customers at once", async () => {
    const file = {
      ...(await packed()),
      areas: {
        automations: {
          rules: [
            {
              ...rule("werbung"),
              actions: [
                {
                  kind: "mail",
                  to: "customer",
                  subject: "Angebot",
                  body: "Hallo",
                  confirmed: true,
                },
              ],
            },
          ],
        },
      },
    };
    await inFirma(async () => {
      await on("automations");
      await applyPackage(file, actor);
      const [incoming] = (await readStoredSetup("automations")).value.rules;
      expect(incoming.isOn).toBe(false);
      expect(incoming.actions[0]).toMatchObject({ confirmed: false });
    });
  });

  it.each([[null], [{}], [{ kind: "dashboard-setup" }], ["text"], [[1]]])(
    "%j is no such file",
    (value) => {
      expect(readPackage(value)).toBeNull();
    }
  );
});

describe("the Startpaket", () => {
  const starter = async (kind: string) => {
    const setup = await packed();
    await inOperator(() => replaceArea("starter", { [kind]: setup }, actor));
  };

  it("is what a new company of this kind begins with", async () => {
    await starter("subcontractor");
    await inOperator(() => applyStarter({ id: FIRMA, kind: "subcontractor" }));
    expect(
      (await inFirma(() => readStoredSetup("roles"))).value.roles
    ).toHaveLength(2);
  });

  it("not for the other kind, and never a reason to fail", async () => {
    await starter("business");
    await inOperator(() => applyStarter({ id: FIRMA, kind: "subcontractor" }));
    expect((await inFirma(() => readStoredSetup("roles"))).version).toBe(0);
    await expect(
      inOperator(() => applyStarter({ id: FIRMA, kind: "unknown" }))
    ).resolves.toBeUndefined();
  });
});
