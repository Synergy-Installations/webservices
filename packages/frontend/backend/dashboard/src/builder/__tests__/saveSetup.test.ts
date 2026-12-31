import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import CompanyModel from "../../db/models/company";
import CompanySetup from "../../db/models/companySetup";
import CustomValues from "../../db/models/customValues";
import FeatureSettings from "../../db/models/featureSettings";
import SettingsVersion from "../../db/models/settingsVersion";
import StepTemplate from "../../db/models/stepTemplate";
import StepTemplateSettings from "../../db/models/stepTemplateSettings";
import { clearCompanyCache } from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import {
  clearFeatureCache,
  isFeatureOn,
  loadFeatures,
  readFeatures,
  saveFeatures,
} from "../../platform/featureStore";
import { OPERATOR_ID } from "../../platform/tenant";
import { CODE_TEMPLATES } from "../../templates/templateList";
import {
  readTemplateSetup,
  readTemplates,
  saveTemplate,
} from "../../templates/templateStore";
import { listVersions, withHistory } from "../history";
import { restoreVersion, saveSetup } from "../saveSetup";
import { loadSetup, readStoredSetup } from "../setupStore";

const db = useMemoryDb([
  CompanyModel,
  CompanySetup,
  CustomValues,
  FeatureSettings,
  SettingsVersion,
  StepTemplate,
  StepTemplateSettings,
]);
const actor = { dbUserId: "0123456789abcdef01234567", accessRights: ["all:*"] };
const FIRMA = "c0000000000000000000000a";
const inOperator = <T>(work: () => Promise<T>) =>
  runAsCompany(OPERATOR_ID, work);
const inFirma = <T>(work: () => Promise<T>) => runAsCompany(FIRMA, work);

const hide = (...keys: string[]) => ({
  menu: { crew: { hidden: keys, order: [], names: {} } },
});

beforeEach(async () => {
  db.clear();
  clearCompanyCache();
  await inOperator(async () => clearFeatureCache());
  await inFirma(async () => clearFeatureCache());
  await CompanyModel.create({
    _id: FIRMA,
    name: "Muster Montage",
    slug: "muster",
    kind: "subcontractor",
    state: "active",
  });
});

describe("saving a part of the setup", () => {
  it("counts at once, only in this company", async () => {
    const answer = await inFirma(() =>
      saveSetup("menu", hide("offers"), { version: 0, actor })
    );
    expect(answer).toMatchObject({ saved: { version: 1 } });
    expect((await inFirma(() => loadSetup("menu"))).menu.crew?.hidden).toEqual([
      "offers",
    ]);
    expect((await inOperator(() => loadSetup("menu"))).menu).toEqual({});
  });

  it("does not write over what somebody else saved meanwhile", async () => {
    await inFirma(async () => {
      await saveSetup("menu", hide("offers"), { version: 0, actor });
      expect(
        await saveSetup("menu", hide("teams"), { version: 0, actor })
      ).toEqual({ conflict: true });
      expect((await readStoredSetup("menu")).value.menu.crew?.hidden).toEqual([
        "offers",
      ]);
    });
  });

  it("keeps every version, and the start before the first one", async () => {
    await inFirma(async () => {
      await saveSetup("menu", hide("offers"), { version: 0, actor });
      await saveSetup("menu", hide("teams"), { version: 1, actor });
      // Nothing changed: no version.
      await saveSetup("menu", hide("teams"), { version: 2, actor });
      const versions = await listVersions("menu");
      expect(versions.map(({ isStart, by }) => [isStart, by])).toEqual([
        [false, actor.dbUserId],
        [false, actor.dbUserId],
        [true, null],
      ]);

      const first = versions[1]._id;
      expect(await restoreVersion(first, actor)).toMatchObject({
        area: "menu",
        changes: [{ key: "Menü – Montageteam" }],
      });
      expect((await loadSetup("menu")).menu.crew?.hidden).toEqual(["offers"]);
      // Going back is a version of its own.
      const [latest] = await listVersions("menu");
      expect(latest.restoredFrom).toBe(first);

      await restoreVersion(versions[2]._id, actor);
      expect((await loadSetup("menu")).menu).toEqual({});
    });
    expect(await inOperator(() => listVersions(null))).toEqual([]);
  });

  it("no company brings back the version of another one", async () => {
    await inFirma(() =>
      saveSetup("menu", hide("offers"), { version: 0, actor })
    );
    const [version] = await inFirma(() => listVersions("menu"));
    expect(
      await inOperator(() => restoreVersion(version._id, actor))
    ).toBeNull();
  });
});

describe("going back", () => {
  const field = (id: string) => ({
    id,
    target: "project",
    type: "text",
    label: id,
  });
  const fieldsNow = async () =>
    (await loadSetup("customFields")).fields.map(({ id, isRetired }) => [
      id,
      isRetired,
    ]);

  it("puts later fields away instead of deleting their values", async () => {
    await inFirma(async () => {
      await saveSetup(
        "customFields",
        { fields: [field("dach")] },
        { version: 0, actor }
      );
      await saveSetup(
        "customFields",
        { fields: [field("dach"), field("zufahrt")] },
        { version: 1, actor }
      );
      await CustomValues.create({
        target: "project",
        targetId: "0123456789abcdef01234567",
        submitId: "0123456789abcdef01234567",
        values: { zufahrt: "eng" },
        updatedAt: new Date(),
      });
      const old = (await listVersions("customFields"))[1]._id;
      // First only a look: nothing is written.
      expect(await restoreVersion(old, actor, true)).toMatchObject({
        changes: [expect.objectContaining({})],
      });
      expect(await fieldsNow()).toEqual([
        ["dach", false],
        ["zufahrt", false],
      ]);
      await restoreVersion(old, actor);
      expect(await fieldsNow()).toEqual([
        ["dach", false],
        ["zufahrt", true],
      ]);
      expect(db.all(CustomValues)[0].values).toEqual({ zufahrt: "eng" });
    });
  });
});

describe("the older settings", () => {
  it("functions can be brought back", async () => {
    await inOperator(async () => {
      const set = (on: boolean) =>
        withHistory("features", actor.dbUserId, () =>
          saveFeatures({ offers: { on, config: {} } })
        );
      await set(true);
      expect(await isFeatureOn("offers")).toBe(true);
      const start = (await listVersions("features")).find(
        ({ isStart }) => isStart
      )!;
      await restoreVersion(start._id, actor);
      expect(await isFeatureOn("offers")).toBe(false);
    });
  });

  it("Vorlagen too, with those that were not there yet gone again", async () => {
    await inOperator(async () => {
      const [standard] = CODE_TEMPLATES;
      const before = await readTemplateSetup();
      expect(before.templates).toEqual([]);
      await withHistory("templates", actor.dbUserId, async () => {
        await saveTemplate(
          standard.key,
          { ...standard, name: "Unser Ablauf" },
          0
        );
        return [{ key: "Name", before: standard.name, after: "Unser Ablauf" }];
      });
      expect((await readTemplates())[0].name).toBe("Unser Ablauf");
      const versions = await listVersions("templates");
      await restoreVersion(versions.at(-1)!._id, actor);
      expect((await readTemplates())[0].name).toBe(standard.name);
      await restoreVersion(versions[0]._id, actor);
      expect((await readTemplates())[0].name).toBe("Unser Ablauf");
    });
  });
});

describe("the standards of the operator", () => {
  const prescribe = (subcontractor: object) =>
    inOperator(() =>
      saveSetup("standards", { subcontractor }, { version: 0, actor })
    );

  it("count in companies of that kind, not for the operator", async () => {
    await prescribe({ stepTasks: { on: true, config: {}, locked: true } });
    expect(await inFirma(() => isFeatureOn("stepTasks"))).toBe(true);
    expect(await inOperator(() => isFeatureOn("stepTasks"))).toBe(false);
  });

  it("a locked function stays as it is, whatever is saved", async () => {
    await prescribe({ stepTasks: { on: false, config: {}, locked: true } });
    await inFirma(async () => {
      expect(
        await saveFeatures({ stepTasks: { on: true, config: {} } })
      ).toEqual([]);
      expect((await readFeatures()).stepTasks).toMatchObject({
        on: false,
        blocked: "operator",
      });
      expect((await loadFeatures()).stepTasks.active).toBe(false);
    });
  });
});
