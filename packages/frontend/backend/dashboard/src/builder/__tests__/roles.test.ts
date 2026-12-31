import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));

import { Types } from "mongoose";
import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import CompanyMember from "../../db/models/companyMember";
import CompanyModel from "../../db/models/company";
import CompanySetup from "../../db/models/companySetup";
import FeatureSettings from "../../db/models/featureSettings";
import SettingsVersion from "../../db/models/settingsVersion";
import User from "../../db/models/user";
import { runAsCompany } from "../../platform/companyContext";
import { membersById } from "../../platform/companyMembers";
import { LAST_ADMIN } from "../rolePeople";
import {
  mayGrant,
  type OwnRole,
  parseRoleSetup,
  readRoleSetup,
  rightsWithRole,
  roleChanges,
} from "../roles";
import { saveSetup } from "../saveSetup";
import { clearSetupCache } from "../setupStore";

const role = (over: Partial<OwnRole> = {}): OwnRole => ({
  id: "buero",
  name: "Büro Muster",
  description: "",
  rights: ["all:submits"],
  ...over,
});
const errorsOf = (roles: unknown[]) => {
  const parsed = parseRoleSetup({ roles });
  return "errors" in parsed ? parsed.errors : null;
};

describe("roles of a company", () => {
  it("only hold rights the program knows", () => {
    expect(
      readRoleSetup({
        roles: [{ ...role(), rights: ["all:submits", "root:*"] }, "x"],
      }).roles
    ).toEqual([role()]);
    expect(errorsOf([{ ...role(), rights: ["root:*"] }])).toHaveProperty([
      "buero.rights",
    ]);
  });

  it("need a name of their own", () => {
    expect(errorsOf([role({ name: "" })])).toHaveProperty(["buero.name"]);
    expect(
      errorsOf([role(), role({ id: "zwei", name: "BÜRO muster" })])
    ).toHaveProperty(["zwei.name"]);
    expect(errorsOf([role(), role({ id: "zwei", name: "Zwei" })])).toBeNull();
  });

  it("nobody grants more than they have", () => {
    expect(mayGrant(["all:*"], ["offer:release"])).toBe(true);
    expect(mayGrant(["offer:*"], ["offer:*"])).toBe(true);
    expect(mayGrant(["offer:*"], ["offer:release"])).toBe(false);
  });

  it("rights from before the user management stay", () => {
    expect(rightsWithRole(["all:steps", "offer:*"], role())).toEqual([
      "all:steps",
      "all:submits",
    ]);
  });

  it("says what changed", () => {
    expect(
      roleChanges(
        { roles: [role(), role({ id: "weg", name: "Weg" })] },
        { roles: [role({ rights: [] })] }
      )
    ).toEqual([
      {
        key: "Büro Muster",
        before: "Alle Anfragen lesen",
        after: "keine Rechte",
      },
      { key: "Weg", before: "Alle Anfragen lesen", after: null },
    ]);
  });
});

describe("a role that changes", () => {
  const db = useMemoryDb([
    CompanyModel,
    CompanyMember,
    CompanySetup,
    FeatureSettings,
    SettingsVersion,
    User,
  ]);
  const FIRMA = "c0000000000000000000000a";
  const ANNA = "00000000000000000000000a";
  const BERT = "00000000000000000000000b";
  const inFirma = <T>(work: () => Promise<T>) => runAsCompany(FIRMA, work);
  const actor = { dbUserId: ANNA, accessRights: ["all:*"] };
  const save = (roles: OwnRole[], version: number, rights = ["all:*"]) =>
    inFirma(() =>
      saveSetup(
        "roles",
        { roles },
        { version, actor: { ...actor, accessRights: rights } }
      )
    );
  const join = (
    userId: string,
    accessRights: string[],
    roleId: string | null
  ) =>
    inFirma(() =>
      CompanyMember.create({
        userId: new Types.ObjectId(userId),
        accessRights,
        roleId,
        active: true,
      })
    );
  const people = () => inFirma(() => membersById([ANNA, BERT]));

  beforeEach(async () => {
    db.clear();
    await inFirma(async () => clearSetupCache());
  });

  it("changes the rights of everybody who has it", async () => {
    await join(ANNA, ["all:*"], null);
    await join(BERT, ["all:submits"], "buero");
    await save([role()], 0);
    const answer = await save([role({ rights: ["offer:*"] })], 1);
    expect(answer).toMatchObject({
      saved: {
        people: [{ userId: BERT, before: ["all:submits"], after: ["offer:*"] }],
      },
    });
    expect((await people()).get(BERT)?.accessRights).toEqual(["offer:*"]);
    expect((await people()).get(ANNA)?.accessRights).toEqual(["all:*"]);
  });

  it("that is deleted leaves the rights", async () => {
    await join(ANNA, ["all:*"], null);
    await join(BERT, ["all:submits"], "buero");
    await save([role()], 0);
    await save([], 1);
    expect((await people()).get(BERT)).toMatchObject({
      accessRights: ["all:submits"],
      roleId: null,
    });
  });

  it("never takes the last administrator away", async () => {
    await join(ANNA, ["all:*"], "chef");
    const chef = role({ id: "chef", name: "Chef", rights: ["all:*"] });
    await save([chef], 0);
    const less = [{ ...chef, rights: [] }];
    expect(await save(less, 1)).toEqual({
      errors: { "chef.rights": LAST_ADMIN },
    });
    await join(BERT, ["all:*"], null);
    expect(await save(less, 1)).toHaveProperty("saved");
  });

  it("gets no right that the person who changes it does not have", async () => {
    expect(
      await save([role({ rights: ["offer:release"] })], 0, ["offer:*"])
    ).toHaveProperty(["errors", "buero.rights"]);
  });
});
