import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";

// Never connects: `mongoose.connect` is replaced below.
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
import { type MemoryDb, useMemoryDb } from "../../calendar/__tests__/memoryDb";
import Company from "../../db/models/company";
import CompanySettings from "../../db/models/companySettings";
import DomainClaim from "../../db/models/domainClaim";
import SupportAccess from "../../db/models/supportAccess";
import {
  addressSwitches,
  clearCompanyCache,
  findCompanyDetails,
} from "../../platform/companies";
import { runAsCompany } from "../../platform/companyContext";
import { clearFeatureCache } from "../../platform/featureStore";
import { changeSlug, lookUpAddress } from "../addressStore";
import {
  addDomain,
  changePurposes,
  checkDomain,
  type DomainDeps,
  listDomains,
  removeDomain,
} from "../domainStore";
import { proofHost } from "../domains";
import { checkLogo } from "../logo";
import { findLogo, loadLook, saveColors, saveLogo } from "../lookStore";
import { OutsideError } from "../outside";
import {
  companiesLettingIn,
  endSupport,
  grantSupport,
  isNewVisit,
  listSupport,
  runningSupport,
} from "../supportStore";

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const ANNA = "111111111111111111111111";
const HOST = "portal.holz.example";
const NOW = new Date("2027-01-10T12:00:00Z");
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
vi.spyOn(console, "error").mockImplementation(() => undefined);
const db: MemoryDb = useMemoryDb([
  Company,
  CompanySettings,
  DomainClaim,
  SupportAccess,
]);
const put = (model: string, doc: Record<string, any>) => {
  const _id = doc._id ?? new Types.ObjectId();
  db.of(model).set(String(_id), { ...doc, _id });
};
const switchOn = async (...keys: string[]) => {
  put("CompanySettings", {
    _id: "features",
    features: Object.fromEntries(
      ["companies", ...keys].map((key) => [key, { on: true, config: {} }])
    ),
  });
  await runAsCompany("synergie", clearFeatureCache);
};

beforeEach(async () => {
  db.clear();
  clearCompanyCache();
  for (const [_id, name, slug] of [
    [HOLZ, "Holz Muster", "holz"],
    [DACH, "Dach Muster", "dach"],
  ]) {
    put("Company", {
      _id,
      name,
      slug,
      kind: "business",
      state: "active",
      domains: [],
    });
  }
  await switchOn(
    "companyAddresses",
    "companyDashboardDomains",
    "supportAccess"
  );
});

/** What the DNS, the hosting and the login service would answer. */
function outside() {
  const txt = new Map<string, string[]>();
  const cname = new Map<string, string[]>();
  const hosted = new Set<string>();
  const satellites = new Set<string>();
  let isDown = false;
  const fail = () => {
    if (isDown) throw new OutsideError("UNREACHABLE", "down");
  };
  const deps: DomainDeps = {
    dns: {
      txt: async (name) => txt.get(name) ?? [],
      cname: async (name) => cname.get(name) ?? [],
    },
    hosting: {
      look: async (host) => {
        fail();
        return { target: "x1.hosting.example", isPointing: cname.has(host) };
      },
      add: async (host) => {
        fail();
        hosted.add(host);
        return { isVerified: true, proof: null };
      },
      verify: async () => ({ isVerified: true, proof: null }),
      remove: async (host) => {
        fail();
        hosted.delete(host);
      },
    },
    login: {
      add: async (host) => {
        satellites.add(host);
        return {
          id: `dmn-${host}`,
          entries: [{ host: `clerk.${host}`, value: "login.example" }],
        };
      },
      remove: async (id) => {
        satellites.delete(id.replace("dmn-", ""));
      },
    },
  };
  return {
    deps,
    hosted,
    satellites,
    setDown: (value: boolean) => (isDown = value),
    /** Types the entries that the page shows. */
    enter: async (companyId: string) => {
      const [view] = await runAsCompany(companyId, listDomains);
      for (const { type, fullName, value } of view.entries) {
        (type === "TXT" ? txt : cname).set(fullName, [value]);
      }
    },
    forget: (name: string) => {
      txt.delete(name);
      cname.delete(name);
    },
  };
}

const both = { website: true, dashboard: true };
const add = async (companyId: string, there: ReturnType<typeof outside>) => {
  const result = await runAsCompany(companyId, () =>
    addDomain(HOST, both, ANNA, there.deps)
  );
  if ("error" in result) throw new Error(result.error);
  return result.id;
};
const check = (
  companyId: string,
  id: string,
  there: ReturnType<typeof outside>
) => runAsCompany(companyId, () => checkDomain(id, there.deps, NOW));

describe("an own domain", () => {
  it("counts only after every step, the dashboard last", async () => {
    const there = outside();
    const id = await add(HOLZ, there);
    // Typed, but not proven: it opens nothing and costs nothing.
    let result = await check(HOLZ, id, there);
    expect(result?.view.status.stage).toBe("waiting");
    expect(there.hosted.size + there.satellites.size).toBe(0);
    expect(await lookUpAddress(HOST)).toEqual({ kind: "ignore" });

    await there.enter(HOLZ);
    result = await check(HOLZ, id, there);
    expect(result?.view.active).toEqual({ website: true, dashboard: false });
    expect(result?.view.entries.map(({ name }) => name)).toEqual([
      "_synergie.portal",
      "portal",
      "clerk.portal",
    ]);
    expect(await lookUpAddress(HOST)).toMatchObject({
      kind: "company",
      id: HOLZ,
      website: true,
      dashboard: false,
      isOwnDomain: true,
      dashboardOrigin: "https://holz.synergie.cc",
    });

    await there.enter(HOLZ);
    result = await check(HOLZ, id, there);
    expect(result).toMatchObject({
      before: { website: true, dashboard: false },
      view: { active: both, status: { stage: "active" } },
      problem: null,
    });
    expect(await lookUpAddress(HOST)).toMatchObject({
      dashboard: true,
      dashboardOrigin: null,
    });
  });

  it("nobody takes the one of somebody else", async () => {
    const there = outside();
    const mine = await add(HOLZ, there);
    // Both may claim it; only the DNS decides.
    const theirs = await add(DACH, there);
    await there.enter(HOLZ);
    expect((await check(DACH, theirs, there))?.view.active).toEqual({
      website: false,
      dashboard: false,
    });
    await check(HOLZ, mine, there);
    expect((await findCompanyDetails(HOLZ))?.domains).toHaveLength(1);

    // Now even with the right entry: it is in use.
    await there.enter(DACH);
    const late = await check(DACH, theirs, there);
    expect(late?.problem).toContain("gehört schon zu einem anderen Bereich");
    expect((await findCompanyDetails(DACH))?.domains).toEqual([]);
    // Taking the claim away must not disturb the one who uses it.
    await runAsCompany(DACH, () => removeDomain(theirs, there.deps));
    expect(there.hosted.has(HOST)).toBe(true);
    await runAsCompany(DACH, async () => {
      expect(await addDomain(HOST, both, ANNA, there.deps)).toEqual({
        error: expect.stringContaining("anderen Bereich"),
      });
    });

    // Freed: open for whoever proves it.
    await runAsCompany(HOLZ, () => removeDomain(mine, there.deps));
    expect(there.hosted.size + there.satellites.size).toBe(0);
    expect((await findCompanyDetails(HOLZ))?.domains).toEqual([]);
    const next = await add(DACH, there);
    await there.enter(DACH);
    await check(DACH, next, there);
    expect((await findCompanyDetails(DACH))?.domains).toHaveLength(1);
  });

  it("stays when an entry or a service is gone for a moment", async () => {
    const there = outside();
    const id = await add(HOLZ, there);
    await there.enter(HOLZ);
    await check(HOLZ, id, there);
    there.forget(proofHost(HOST));
    let result = await check(HOLZ, id, there);
    expect(result?.view).toMatchObject({
      active: { website: true },
      status: { stage: "broken" },
    });
    there.setDown(true);
    result = await check(HOLZ, id, there);
    expect(result?.problem).toContain("gerade nicht geklappt");
    expect(result?.view.active.website).toBe(true);

    // Removing: closed here at once, tried again out there.
    expect(
      await runAsCompany(HOLZ, () => removeDomain(id, there.deps))
    ).toEqual({ error: expect.any(String) });
    expect((await findCompanyDetails(HOLZ))?.domains).toEqual([]);
    expect(await runAsCompany(HOLZ, listDomains)).toHaveLength(1);
    there.setDown(false);
    await runAsCompany(HOLZ, () => removeDomain(id, there.deps));
    expect(await runAsCompany(HOLZ, listDomains)).toEqual([]);
    expect(there.hosted.size).toBe(0);
  });

  it("each purpose can go on its own", async () => {
    const there = outside();
    const id = await add(HOLZ, there);
    for (let step = 0; step < 2; step++) {
      await there.enter(HOLZ);
      await check(HOLZ, id, there);
    }
    await runAsCompany(HOLZ, () =>
      changePurposes(id, { website: true, dashboard: false }, there.deps)
    );
    expect((await findCompanyDetails(HOLZ))?.domains).toEqual([
      { host: HOST, purpose: "website", state: "active" },
    ]);
    expect(there.satellites.size).toBe(0);
  });

  it("the dashboard needs the switch of the operator", async () => {
    await switchOn("companyAddresses");
    await runAsCompany(HOLZ, async () => {
      expect(await addDomain(HOST, both, ANNA, outside().deps)).toEqual({
        error: expect.stringContaining("noch nicht freigeschaltet"),
      });
    });
    expect(await addressSwitches()).toEqual({
      companyAddresses: true,
      companyDashboardDomains: false,
    });
  });
});

describe("the address below synergie.cc", () => {
  it("belongs to one company, and the old one leads to it", async () => {
    expect(await lookUpAddress("holz.synergie.cc")).toMatchObject({
      kind: "company",
      id: HOLZ,
      dashboard: true,
      isOwnDomain: false,
    });
    expect(await lookUpAddress("nichts.synergie.cc")).toEqual({
      kind: "unknown",
    });
    for (const ours of ["synergie.cc", "www.synergie.cc", "x.vercel.app"]) {
      expect(await lookUpAddress(ours), ours).toEqual({ kind: "ignore" });
    }

    await runAsCompany(HOLZ, async () => {
      expect(await changeSlug("dach", NOW)).toEqual({ error: "SLUG_TAKEN" });
      expect(await changeSlug("tischler")).toEqual({ before: "holz" });
    });
    expect(await lookUpAddress("holz.synergie.cc")).toEqual({
      kind: "moved",
      slug: "tischler",
    });
    await runAsCompany(DACH, async () => {
      expect(await changeSlug("holz")).toEqual({ error: "SLUG_TAKEN" });
    });
    await runAsCompany(HOLZ, async () => {
      expect(await changeSlug("eins")).toEqual({ before: "tischler" });
      expect(await changeSlug("zwei")).toEqual({ before: "eins" });
      expect(await changeSlug("drei")).toEqual({ error: "TOO_MANY_CHANGES" });
    });
  });

  it("opens nothing while it is switched off", async () => {
    await switchOn();
    expect(await lookUpAddress("holz.synergie.cc")).toEqual({ kind: "off" });
    expect(await lookUpAddress("nichts.synergie.cc")).toEqual({
      kind: "ignore",
    });
  });
});

describe("access for help", () => {
  const until = hours(24);

  it("runs in one company, ends by itself and at once when ended", async () => {
    await runAsCompany(HOLZ, async () => {
      expect(await runningSupport(NOW)).toBeNull();
      await grantSupport({ level: "read", until }, ANNA, NOW);
      expect(await runningSupport(NOW)).toMatchObject({ level: "read" });
      expect(await runningSupport(until)).toBeNull();
    });
    expect(await runAsCompany(DACH, () => runningSupport(NOW))).toBeNull();
    expect(Array.from((await companiesLettingIn(NOW)).keys())).toEqual([HOLZ]);
    expect((await companiesLettingIn(until)).size).toBe(0);

    await runAsCompany(HOLZ, async () => {
      // A new one replaces the one before.
      await grantSupport({ level: "write", until }, ANNA, hours(1));
      expect(await runningSupport(hours(1))).toMatchObject({ level: "write" });
      expect(await endSupport(hours(2))).toBe(true);
      expect(await runningSupport(hours(2))).toBeNull();
      expect(await endSupport(hours(2))).toBe(false);
      expect(await listSupport()).toHaveLength(2);
    });
  });

  it("counts for nobody while the switch is off", async () => {
    await runAsCompany(HOLZ, () =>
      grantSupport({ level: "read", until }, ANNA, NOW)
    );
    await switchOn();
    expect(await runAsCompany(HOLZ, () => runningSupport(NOW))).toBeNull();
  });

  it("notes a visit once for each person and area", async () => {
    await runAsCompany(HOLZ, async () => {
      const { id } = await grantSupport({ level: "read", until }, ANNA, NOW);
      const visit = (who: string, key: string, at: Date) =>
        isNewVisit(id, who, key, at);
      const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
      expect(await visit("p1", "submits", NOW)).toBe(true);
      expect(await visit("p1", "submits", minutes(5))).toBe(false);
      expect(await visit("p1", "settings", minutes(5))).toBe(true);
      expect(await visit("p2", "submits", minutes(5))).toBe(true);
      expect(await visit("p1", "submits", minutes(31))).toBe(true);
    });
  });
});

describe("logo and colours", () => {
  const logo = () => {
    const checked = checkLogo(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'
      )
    );
    if ("error" in checked) throw new Error(checked.error);
    return checked.value;
  };

  it("belong to the company", async () => {
    await runAsCompany(HOLZ, async () => {
      await saveColors({ color: "#1a5f7a", accentColor: "" });
      await saveLogo(logo());
      expect(await loadLook()).toEqual({
        color: "#1a5f7a",
        accentColor: "",
        logo: logo().name,
      });
    });
    expect((await findCompanyDetails(DACH))?.look.logo).toBe("");
    expect(await findLogo(HOLZ, logo().name)).toMatchObject({
      type: "image/svg+xml",
    });
    expect(await findLogo(DACH, logo().name)).toBeNull();
    expect(await findLogo(HOLZ, "../../etc")).toBeNull();

    const before = await runAsCompany(HOLZ, () => saveLogo(null));
    expect(before.logo).toBe(logo().name);
    expect(await findLogo(HOLZ, logo().name)).toBeNull();
  });

  it("the operator gets a document only when it chooses something", async () => {
    await runAsCompany("synergie", async () => {
      expect(await loadLook()).toMatchObject({ color: "", logo: "" });
      await saveColors({ color: "#1a5f7a", accentColor: "" });
      expect((await loadLook()).color).toBe("#1a5f7a");
    });
    expect(db.of("Company").get("synergie")).toMatchObject({
      kind: "operator",
      state: "active",
    });
    expect(await findCompanyDetails("synergie")).toMatchObject({
      name: "SYNERGIE Montagen",
      kind: "operator",
    });
  });
});
