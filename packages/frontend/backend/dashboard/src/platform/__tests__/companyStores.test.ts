import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";

// Never connects: `mongoose.connect` is replaced below. (Mocking the module
// itself fails now and then, when several places import it at once.)
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
import { type MemoryDb, useMemoryDb } from "../../calendar/__tests__/memoryDb";
import Booking from "../../db/models/booking";
import Company from "../../db/models/company";
import CompanyMember from "../../db/models/companyMember";
import CompanySettings from "../../db/models/companySettings";
import Submit from "../../db/models/submit";
import Team from "../../db/models/team";
import User from "../../db/models/user";
import {
  buildTeamFeed,
  ensureIcsToken,
} from "../../scheduling/externalCalendar";
import {
  clearCompanyCache,
  companyIds,
  companyOfHost,
  findCompany,
  listCompanies,
  openCompanyIds,
} from "../companies";
import { NoCompanyError, runAsCompany } from "../companyContext";
import {
  backgroundOrigin,
  companyIdentity,
  linkOrigin,
  siteOrigin,
} from "../companyIdentity";
import {
  hasOtherAdmin,
  joinTeam,
  listMembers,
  membershipHere,
  membershipsOf,
  membersOfTeams,
} from "../companyMembers";
import { forEachCompany } from "../eachCompany";
import { clearFeatureCache } from "../featureStore";
import { ownPeopleFilter } from "../people";

/** Everything that knows more than one company, on a database in memory. */

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const id = (n: number) => String(n).padStart(24, "0");
const [ANNA, BERT, CARLA, GAST] = [1, 2, 3, 4].map(id);
const TEAM = id(20);

vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
const db: MemoryDb = useMemoryDb([
  Booking,
  Company,
  CompanyMember,
  CompanySettings,
  Submit,
  Team,
  User,
]);
const put = (model: string, doc: Record<string, any>) => {
  const _id = doc._id ?? new Types.ObjectId();
  db.of(model).set(String(_id), { ...doc, _id });
};
const member = (
  tenantId: string,
  userId: string,
  accessRights: string[],
  over: object = {}
) =>
  put("CompanyMember", {
    tenantId,
    userId: new Types.ObjectId(userId),
    accessRights,
    montageTeamId: null,
    active: true,
    createdAt: new Date(),
    ...over,
  });
const user = (userId: string, name: string, over: object = {}) =>
  put("User", {
    _id: new Types.ObjectId(userId),
    emailAddress: `${name}@example.com`,
    accessRights: [],
    montageTeamId: null,
    createdAt: new Date(),
    ...over,
  });
const asUser = (userId: string) => db.of("User").get(userId) as any;

beforeEach(() => {
  db.clear();
  clearCompanyCache();
  vi.unstubAllEnvs();
  put("Company", {
    _id: HOLZ,
    name: "Holz Muster",
    kind: "business",
    state: "active",
    slug: "holz",
    domains: [],
  });
  put("Company", {
    _id: DACH,
    name: "Dach Muster",
    kind: "subcontractor",
    state: "readOnly",
    slug: "dach",
    domains: [
      { host: "kunden.dach.example", purpose: "dashboard", state: "active" },
    ],
  });
  user(ANNA, "anna", { accessRights: ["all:*"] });
  user(BERT, "bert");
  user(CARLA, "carla");
  user(GAST, "gast");
  member(HOLZ, BERT, ["all:*"]);
  member(DACH, BERT, ["all:submits"]);
  member(DACH, CARLA, ["all:*"]);
});

describe("companies", () => {
  it("the operator is there without a document", async () => {
    expect(await findCompany("synergie")).toMatchObject({
      kind: "operator",
      state: "active",
    });
    // Whatever somebody writes into the database.
    clearCompanyCache();
    put("Company", {
      _id: "synergie",
      name: "SYNERGIE Muster",
      kind: "business",
      state: "closed",
      slug: "holz2",
    });
    expect(await findCompany("synergie")).toEqual({
      id: "synergie",
      name: "SYNERGIE Muster",
      kind: "operator",
      state: "active",
    });
    expect((await listCompanies()).map((company) => company.id)).toEqual([
      "synergie",
      DACH,
      HOLZ,
    ]);
  });

  it("finds them by address, never the operator", async () => {
    expect(await companyOfHost("holz.synergie.cc")).toBe(HOLZ);
    expect(await companyOfHost("kunden.dach.example:443")).toBe(DACH);
    expect(await companyOfHost("synergie.cc")).toBeNull();
    expect(await companyOfHost("nobody.synergie.cc")).toBeNull();
    expect(await companyOfHost(null)).toBeNull();
  });

  it("lists them by state", async () => {
    expect(await companyIds()).toEqual(["synergie", HOLZ]);
    expect(await openCompanyIds()).toEqual(["synergie", HOLZ, DACH]);
  });
});

describe("members", () => {
  it("the operator's are the users with a right or a team", async () => {
    await runAsCompany("synergie", async () => {
      expect((await listMembers()).map(({ userId }) => userId)).toEqual([ANNA]);
      expect(await membershipHere(asUser(ANNA))).toMatchObject({
        accessRights: ["all:*"],
      });
      expect(await membershipHere(asUser(BERT))).toBeNull();
    });
  });

  it("the others have their own, whatever somebody is at the operator", async () => {
    await runAsCompany(HOLZ, async () => {
      expect((await listMembers()).map(({ userId }) => userId)).toEqual([BERT]);
      expect(await membershipHere(asUser(ANNA))).toBeNull();
      expect(await hasOtherAdmin(BERT)).toBe(false);
    });
    await runAsCompany(DACH, async () => {
      expect(await hasOtherAdmin(BERT)).toBe(true);
      expect(await hasOtherAdmin(CARLA)).toBe(false);
    });
  });

  it("knows every company of a person, also without a frame", async () => {
    const of = async (userId: string) =>
      (await membershipsOf(asUser(userId))).map(({ companyId }) => companyId);
    expect(await of(ANNA)).toEqual(["synergie"]);
    expect((await of(BERT)).sort()).toEqual([HOLZ, DACH].sort());
    expect(await of(GAST)).toEqual([]);
  });

  it("joining a team changes only the company it happens in", async () => {
    await runAsCompany(HOLZ, async () => {
      expect(await joinTeam(GAST, TEAM)).toBe(true);
      expect(await membersOfTeams([new Types.ObjectId(TEAM)])).toMatchObject([
        { userId: GAST, accessRights: [] },
      ]);
    });
    await runAsCompany(DACH, async () =>
      expect(await membersOfTeams([new Types.ObjectId(TEAM)])).toEqual([])
    );
    expect(asUser(GAST).montageTeamId).toBeNull();
  });

  it("rights of somebody who left do not come back with a team", async () => {
    db.clear();
    member(HOLZ, GAST, ["all:*"], { active: false });
    await runAsCompany(HOLZ, async () => {
      expect(await joinTeam(GAST, TEAM)).toBe(true);
      expect(await listMembers()).toMatchObject([{ accessRights: [] }]);
    });
    expect(db.of("CompanyMember").size).toBe(1);
  });

  it("a search only finds the own people", async () => {
    put("Submit", {
      tenantId: HOLZ,
      members: [{ userUid: GAST, rights: ["read"] }],
    });
    put("Submit", { members: [{ userUid: CARLA, rights: ["read"] }] });
    const found = (companyId: string) =>
      runAsCompany(companyId, async () => {
        const users = await User.find(await ownPeopleFilter()).lean<
          { emailAddress: string }[]
        >();
        return users.map((entry) => entry.emailAddress.split("@")[0]).sort();
      });
    expect(await found(HOLZ)).toEqual(["bert", "gast"]);
    expect(await found(DACH)).toEqual(["bert", "carla"]);
    // Carla takes part here, Bert and the guest only elsewhere.
    expect(await found("synergie")).toEqual(["anna", "carla"]);
  });
});

describe("how a company shows itself", () => {
  const identity = (companyId: string) =>
    runAsCompany(companyId, companyIdentity);

  it("the operator as ever", async () => {
    expect(await identity("synergie")).toMatchObject({
      isOperator: true,
      office: "office@synergie.cc",
      replyTo: null,
      ownOrigin: null,
    });
  });

  it("another company never with the office of the operator", async () => {
    // Nothing filled in yet: the first admin.
    expect(await identity(HOLZ)).toMatchObject({
      name: "Holz Muster",
      office: "bert@example.com",
      replyTo: "bert@example.com",
    });
    put("CompanySettings", {
      _id: `company:${HOLZ}`,
      tenantId: HOLZ,
      name: 'Holz "Muster" <GmbH>',
      email: "buero@holz.example",
    });
    const full = await identity(HOLZ);
    expect(full.office).toBe("buero@holz.example");
    expect(full.from).toBe('"Holz Muster GmbH" <office@synergie.cc>');
    db.of("CompanyMember").clear();
    db.of("CompanySettings").clear();
    expect((await identity(HOLZ)).office).toBeNull();
  });

  it("links lead to the own address, else where they led before", async () => {
    vi.stubEnv("DASHBOARD_ORIGIN", "");
    const switchOn = async (...keys: string[]) => {
      put("CompanySettings", {
        _id: "features",
        features: Object.fromEntries(
          keys.map((key) => [key, { on: true, config: {} }])
        ),
      });
      await runAsCompany("synergie", clearFeatureCache);
    };
    const origins = (companyId: string) =>
      runAsCompany(companyId, () =>
        Promise.all([
          linkOrigin("https://preview.example"),
          siteOrigin(),
          backgroundOrigin(),
        ])
      );
    await runAsCompany("synergie", async () =>
      expect(await linkOrigin("http://localhost:3000")).toBe(
        "http://localhost:3000"
      )
    );
    const asBefore = [
      "https://preview.example",
      "https://synergie.cc",
      "https://synergie.cc",
    ];
    const all = (origin: string) => Array(3).fill(origin);
    for (const companyId of ["synergie", HOLZ, DACH]) {
      expect(await origins(companyId)).toEqual(asBefore);
    }

    await switchOn("companies", "companyAddresses");
    expect(await origins(HOLZ)).toEqual(all("https://holz.synergie.cc"));
    expect(await origins(DACH)).toEqual(all("https://dach.synergie.cc"));

    await switchOn("companies", "companyAddresses", "companyDashboardDomains");
    expect(await origins(HOLZ)).toEqual(all("https://holz.synergie.cc"));
    expect(await origins(DACH)).toEqual(all("https://kunden.dach.example"));
    expect(await origins("synergie")).toEqual(asBefore);
    await switchOn();
  });
});

describe("background tasks", () => {
  it("run in each company; one that fails stops nobody", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: string[] = [];
    const work = async (companyId: string) => {
      seen.push(companyId);
      if (companyId === HOLZ) throw new Error("broken");
      return Submit.countDocuments({});
    };
    put("Submit", { title: "old", members: [] });
    put("Submit", { tenantId: DACH, members: [] });
    await expect(
      forEachCompany("test", work, ["active", "readOnly"])
    ).rejects.toThrow(`test failed for ${HOLZ}`);
    expect(seen).toEqual(["synergie", HOLZ, DACH]);
    expect(await forEachCompany("test", work, ["readOnly"])).toEqual([
      { companyId: "synergie", result: 1 },
      { companyId: DACH, result: 1 },
    ]);
  });
});

describe("the calendar feed", () => {
  it("shows the team of its company; none of a closed one", async () => {
    put("Team", {
      _id: new Types.ObjectId(TEAM),
      tenantId: HOLZ,
      name: "Eins",
    });
    // The same team in a booking of another company must not appear.
    for (const [tenantId, customerName] of [
      [HOLZ, "Kunde Holz"],
      [DACH, "Kunde Dach"],
    ]) {
      put("Booking", {
        tenantId,
        customerName,
        teamIds: [new Types.ObjectId(TEAM)],
        status: "confirmed",
        startDate: "2099-01-05",
        endDate: "2099-01-05",
        workingDays: ["2099-01-05"],
      });
    }
    const token = await runAsCompany(HOLZ, () => ensureIcsToken(TEAM));
    await expect(ensureIcsToken(TEAM)).rejects.toThrow(NoCompanyError);
    const feed = await buildTeamFeed(token);
    expect(feed).toContain("Kunde Holz");
    expect(feed).not.toContain("Kunde Dach");
    expect(feed).toContain("Holz Muster");
    expect(await buildTeamFeed("x".repeat(32))).toBeNull();

    db.of("Company").get(HOLZ)!.state = "closed";
    clearCompanyCache();
    expect(await buildTeamFeed(token)).toBeNull();
  });
});
