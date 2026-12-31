import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose, { Types } from "mongoose";
import {
  MemoryDb,
  useMemoryDb,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";

/**
 * Two companies and the operator on one database, with the real routes and
 * the real models. Every person sees only what belongs to the company they
 * are in, whatever they send along.
 */

// Never connects: `mongoose.connect` is replaced below. (Mocking the module
// itself fails now and then, when several places import it at once.)
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});

const { state } = vi.hoisted(() => ({
  state: {
    /** Clerk id of whoever asks, or null. */
    userId: null as string | null,
    emails: {} as Record<string, string[]>,
    mails: [] as any[],
  },
}));

vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: state.userId }),
  clerkClient: async () => ({
    users: {
      getUserList: async ({ emailAddress }: { emailAddress: string[] }) => ({
        data: Object.entries(state.emails)
          .filter(([, own]) => own.some((e) => emailAddress.includes(e)))
          .map(([id, own]) => ({
            id,
            emailAddresses: own.map((address) => ({
              emailAddress: address,
              verification: { status: "verified" },
            })),
          })),
      }),
      getUser: async (id: string) => ({
        id,
        emailAddresses: (state.emails[id] ?? []).map((emailAddress) => ({
          id: emailAddress,
          emailAddress,
          verification: { status: "verified" },
        })),
        phoneNumbers: [],
        privateMetadata: {},
        publicMetadata: {},
      }),
    },
  }),
}));
const sendDashboardMail = vi.hoisted(
  () => async (to: string, content: object) => {
    state.mails.push({ to, ...content });
  }
);
vi.mock("@com.synergy/frontend-backend-dashboard/sendDashboardMail", () => ({
  sendDashboardMail,
  default: sendDashboardMail,
  sendDashboardMailEach: async () => {
    throw new Error("must not be reached");
  },
}));

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const id = (n: number) => String(n).padStart(24, "0");
/** Clerk id and Mongo id of everybody who appears. */
const PEOPLE = {
  olga: { _id: id(1), rights: ["all:*"], name: "Olga" },
  hanna: { _id: id(2), rights: [], name: "Hanna" },
  dora: { _id: id(3), rights: [], name: "Dora" },
  // Admin of the operator and office of Holz.
  otto: { _id: id(4), rights: ["all:submits"], name: "Otto" },
  karl: { _id: id(5), rights: [], name: "Karl" },
} as const;
type Person = keyof typeof PEOPLE;
const PROJECTS = {
  old: id(11),
  operator: id(12),
  holz: id(13),
  dach: id(14),
};

vi.setConfig({ testTimeout: 30_000 });

let db: MemoryDb;
let models: Record<string, any>;
let wrappers: typeof import("../../../app/[locale]/api/dashboard/_company");
let companies: typeof import("@com.synergy/frontend-backend-dashboard/platform/companies");
let features: typeof import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
let context: typeof import("@com.synergy/frontend-backend-dashboard/platform/companyContext");

const put = (model: string, doc: Record<string, any>) => {
  const _id =
    typeof doc._id === "string" && Types.ObjectId.isValid(doc._id)
      ? model === "Company"
        ? doc._id
        : new Types.ObjectId(doc._id)
      : (doc._id ?? new Types.ObjectId());
  db.of(model).set(String(_id), { ...doc, _id });
};

const request = (
  path: string,
  {
    method = "GET",
    host = "synergie.cc",
    company,
    cookie,
    body,
  }: {
    method?: string;
    host?: string;
    company?: string;
    cookie?: string;
    body?: unknown;
  } = {}
) =>
  new NextRequest(`https://${host}/at-AT/api/dashboard/${path}`, {
    method,
    headers: {
      host,
      ...(company ? { "x-company": company } : {}),
      ...(cookie ? { cookie: `firma=${cookie}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const as = (person: Person | null) => {
  state.userId = person && `clerk_${person}`;
};
const answer = async (response: Response) => ({
  status: response.status,
  body: await response.json(),
});
const setState = (company: string, value: string) => {
  db.of("Company").get(company)!.state = value;
  companies.clearCompanyCache();
};
const setSwitch = (isOn: boolean) => {
  db.of(models.FeatureSettings.modelName).set("features", {
    _id: "features",
    features: { companies: { on: isOn, config: {} } },
  });
};

beforeAll(async () => {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  models = {
    User: (await import("@com.synergy/frontend-backend-dashboard/user"))
      .default,
    Submit: (await import("@com.synergy/frontend-backend-dashboard/submit"))
      .default,
    Step: (await import("@com.synergy/frontend-backend-dashboard/step"))
      .default,
    Team: (await import("@com.synergy/frontend-backend-dashboard/team"))
      .default,
    AuditLog: (await import("@com.synergy/frontend-backend-dashboard/auditLog"))
      .default,
    AccessRequest: (
      await import("@com.synergy/frontend-backend-dashboard/accessRequest")
    ).default,
    Application: (
      await import("@com.synergy/frontend-backend-dashboard/montageTeamApplication")
    ).default,
    Company: (
      await import("@com.synergy/frontend-backend-dashboard/models/company")
    ).default,
    CompanyMember: (
      await import("@com.synergy/frontend-backend-dashboard/models/companyMember")
    ).default,
    // Stands for everything in the collection „settings“.
    GuestAssignment: (
      await import("@com.synergy/frontend-backend-dashboard/models/guestAssignment")
    ).default,
    FeatureSettings: (
      await import("@com.synergy/frontend-backend-dashboard/models/featureSettings")
    ).default,
  };
  wrappers = await import("../../../app/[locale]/api/dashboard/_company");
  companies =
    await import("@com.synergy/frontend-backend-dashboard/platform/companies");
  features =
    await import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
  context =
    await import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
  db = useMemoryDb(Object.values(models));
}, 60_000);

beforeEach(async () => {
  db.clear();
  state.mails = [];
  companies.clearCompanyCache();
  for (const [name, person] of Object.entries(PEOPLE)) {
    state.emails[`clerk_${name}`] = [`${name}@example.com`];
    put("User", {
      _id: person._id,
      createdUserAuthId: `clerk_${name}`,
      firstName: person.name,
      lastName: "Muster",
      emailAddress: `${name}@example.com`,
      accessRights: [...person.rights],
      accessRightsSyncedAt: new Date(),
      montageTeamId: null,
      status: "complete",
      createdAt: new Date(),
    });
  }
  const company = { state: "active", kind: "business", domains: [], look: {} };
  put("Company", { ...company, _id: HOLZ, name: "Holz Muster", slug: "holz" });
  put("Company", {
    ...company,
    _id: DACH,
    name: "Dach Muster",
    slug: "dach",
    domains: [
      { host: "kunden.dach.example", purpose: "dashboard", state: "active" },
      { host: "neu.dach.example", purpose: "dashboard", state: "pending" },
    ],
  });
  const member = (
    tenantId: string,
    person: Person,
    accessRights: string[],
    active = true
  ) =>
    put("CompanyMember", {
      tenantId,
      userId: new Types.ObjectId(PEOPLE[person]._id),
      accessRights,
      montageTeamId: null,
      active,
      createdAt: new Date(),
    });
  member(HOLZ, "hanna", ["all:*"]);
  member(HOLZ, "otto", ["all:*"]);
  member(DACH, "dora", ["all:*"]);
  member(DACH, "hanna", ["all:*"], false);

  const project = (name: keyof typeof PROJECTS, over: object) =>
    put("Submit", {
      _id: PROJECTS[name],
      title: name,
      data: {},
      members: [],
      emailAddress: "",
      createdAt: new Date(),
      ...over,
    });
  // From before there were companies.
  project("old", { emailAddress: "karl@example.com" });
  project("operator", { tenantId: "synergie" });
  project("holz", {
    tenantId: HOLZ,
    members: [{ userUid: PEOPLE.karl._id, rights: ["read"] }],
  });
  project("dach", {
    tenantId: DACH,
    members: [{ userUid: PEOPLE.hanna._id, rights: ["read"] }],
  });
  setSwitch(true);
  for (const companyId of ["synergie", HOLZ, DACH]) {
    await context.runAsCompany(companyId, features.clearFeatureCache);
  }
});

describe("the wrappers", () => {
  /** Says where it runs and as what. */
  const probe = async (req: NextRequest, _context?: unknown) => {
    const { getCurrentUser, json } =
      await import("../../../app/[locale]/api/dashboard/_auth");
    const ctx = await getCurrentUser(req);
    return json({
      company: context.currentCompanyId(),
      role: ctx?.role ?? null,
      isAdmin: ctx?.isAdmin ?? false,
      isOperator: ctx?.isOperator ?? null,
    });
  };
  const inCompany = async (
    person: Person | null,
    options: Parameters<typeof request>[1] = {},
    rules = {}
  ) => {
    as(person);
    return answer(
      await wrappers.companyRoute(probe, rules)(request("x", options))
    );
  };
  const inProject = async (person: Person, name: keyof typeof PROJECTS) => {
    as(person);
    return answer(
      await wrappers.projectRoute(probe)(
        request("x", { company: "synergie" }),
        { params: { id: PROJECTS[name] } } as never
      )
    );
  };

  it("somebody without a company is a guest of the operator", async () => {
    expect((await inCompany("karl")).body).toEqual({
      company: "synergie",
      role: "customer",
      isAdmin: false,
      isOperator: false,
    });
  });

  it("works in the own company with the rights there", async () => {
    expect((await inCompany("hanna")).body).toMatchObject({
      company: HOLZ,
      isAdmin: true,
      isOperator: false,
    });
    // Belongs to two: the operator first, there without all rights.
    expect((await inCompany("otto")).body).toMatchObject({
      company: "synergie",
      isAdmin: false,
    });
    expect((await inCompany("otto", { company: HOLZ })).body).toMatchObject({
      company: HOLZ,
      isAdmin: true,
    });
    expect((await inCompany("otto", { cookie: HOLZ })).body.company).toBe(HOLZ);
  });

  it("refuses the header of a company the person is not in", async () => {
    // Dach took Hanna out.
    for (const company of [DACH, "synergie", id(99), "x"]) {
      const { status, body } = await inCompany("hanna", { company });
      expect(status).toBe(403);
      expect(body.code).toBe("COMPANY_NOT_MEMBER");
      expect(body.error).toMatch(/nicht mehr/);
    }
    // Also the admin of the operator.
    expect((await inCompany("olga", { company: HOLZ })).status).toBe(403);
  });

  it("an old cookie changes nothing", async () => {
    expect((await inCompany("hanna", { cookie: DACH })).body.company).toBe(
      HOLZ
    );
    expect((await inCompany("olga", { cookie: HOLZ })).body.company).toBe(
      "synergie"
    );
  });

  it("nobody switches while the function is off", async () => {
    setSwitch(false);
    expect((await inCompany("otto", { cookie: HOLZ })).body.company).toBe(
      "synergie"
    );
    expect((await inCompany("otto", { company: HOLZ })).status).toBe(403);
    // Whoever has only one company keeps it.
    expect((await inCompany("hanna")).body.company).toBe(HOLZ);
  });

  it("at the address of a company everybody else is a guest", async () => {
    for (const host of ["dach.synergie.cc", "kunden.dach.example"]) {
      expect((await inCompany("olga", { host })).body).toMatchObject({
        company: DACH,
        role: "customer",
        isAdmin: false,
      });
      expect((await inCompany("hanna", { host })).body.isAdmin).toBe(false);
      expect((await inCompany("dora", { host })).body.isAdmin).toBe(true);
    }
    // Not checked yet, so it could be anybody's.
    expect(
      (await inCompany("olga", { host: "neu.dach.example" })).body.company
    ).toBe("synergie");
  });

  it("a project always runs in its own company", async () => {
    expect((await inProject("olga", "old")).body).toMatchObject({
      company: "synergie",
      isAdmin: true,
    });
    expect((await inProject("olga", "holz")).body).toMatchObject({
      company: HOLZ,
      role: "customer",
      isAdmin: false,
    });
    expect((await inProject("hanna", "holz")).body.isAdmin).toBe(true);
    for (const name of ["old", "operator", "dach"] as const) {
      expect((await inProject("hanna", name)).body.isAdmin).toBe(false);
    }
  });

  it("an unknown project is one of the operator", async () => {
    as("hanna");
    for (const unknown of [id(98), "nothing", "[object Object]"]) {
      const response = await wrappers.projectRoute(probe)(request("x"), {
        params: { id: unknown },
      } as never);
      expect((await response.json()).company).toBe("synergie");
    }
  });

  it("reads only in a company that is read-only", async () => {
    setState(HOLZ, "readOnly");
    expect((await inCompany("hanna")).status).toBe(200);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const { status, body } = await inCompany("hanna", { method });
      expect(status).toBe(403);
      expect(body.code).toBe("COMPANY_READ_ONLY");
    }
    as("karl");
    const write = await wrappers.projectRoute(probe)(
      request("x", { method: "POST" }),
      { params: { id: PROJECTS.holz } } as never
    );
    expect((await write.json()).code).toBe("COMPANY_READ_ONLY");
  });

  it("a closed company opens only for its admins, only for the export", async () => {
    setState(HOLZ, "closed");
    expect((await inCompany("hanna")).body.code).toBe("COMPANY_CLOSED");
    const host = "holz.synergie.cc";
    const exporting = { inClosed: true };
    expect((await inCompany("hanna", { host }, exporting)).status).toBe(200);
    expect((await inCompany("karl", { host }, exporting)).status).toBe(403);
    expect((await inCompany("olga", { host }, exporting)).status).toBe(403);
    expect((await inCompany("hanna", { host })).status).toBe(403);
  });

  it("forms belong to the company of the address", async () => {
    as("hanna");
    const send = async (host: string) =>
      answer(
        await wrappers.publicRoute(probe)(
          // Header and cookie mean nothing here.
          request("x", { method: "POST", host, company: DACH, cookie: DACH })
        )
      );
    expect((await send("synergie.cc")).body.company).toBe("synergie");
    expect((await send("holz.synergie.cc")).body.company).toBe(HOLZ);
    expect((await send("unknown.example")).body.company).toBe("synergie");
    setState(HOLZ, "readOnly");
    expect((await send("holz.synergie.cc")).status).toBe(403);
  });

  it("only admins of the operator administrate the platform", async () => {
    const ask = async (person: Person | null, options = {}) => {
      as(person);
      return (await wrappers.operatorRoute(probe)(request("x", options)))
        .status;
    };
    expect(await ask(null)).toBe(401);
    expect(await ask("hanna")).toBe(403);
    expect(await ask("hanna", { host: "holz.synergie.cc" })).toBe(403);
    expect(await ask("otto", { company: HOLZ })).toBe(403);
    expect(await ask("karl")).toBe(403);
    expect(await ask("olga", { host: "holz.synergie.cc" })).toBe(200);
  });
});

describe("the real routes", () => {
  const load = async () => ({
    submits: await import("../../../app/[locale]/api/dashboard/submits/route"),
    submit:
      await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
    projectMe:
      await import("../../../app/[locale]/api/dashboard/submits/[id]/me/route"),
    me: await import("../../../app/[locale]/api/dashboard/me/route"),
    users:
      await import("../../../app/[locale]/api/dashboard/admin/users/route"),
    user: await import("../../../app/[locale]/api/dashboard/admin/users/[id]/route"),
    search:
      await import("../../../app/[locale]/api/dashboard/users/searchUsers/route"),
    companies:
      await import("../../../app/[locale]/api/dashboard/operator/companies/route"),
  });
  let route: Awaited<ReturnType<typeof load>>;
  beforeAll(async () => {
    route = await load();
  }, 60_000);
  const locale = { params: { locale: "at-AT" } };

  const list = async (person: Person, options = {}) => {
    as(person);
    const { GET } = route.submits;
    const { status, body } = await answer(
      await GET(request("submits", options))
    );
    expect(status).toBe(200);
    return Object.fromEntries(
      body.data.map((entry: any) => [entry.title, entry.company?.name ?? null])
    );
  };

  it("„Alle Anfragen“ shows the own company and where one takes part", async () => {
    expect(await list("olga")).toEqual({ old: null, operator: null });
    expect(await list("hanna")).toEqual({ holz: null, dach: "Dach Muster" });
    expect(await list("dora")).toEqual({ dach: null });
    // The customer has no company: everything in one list.
    expect(await list("karl")).toEqual({ old: null, holz: "Holz Muster" });
  });

  it("the rights of the own company never reach another one", async () => {
    // Admin at both places, looking from one of them: only takes part where
    // named, here nowhere.
    expect(await list("otto")).toEqual({ old: null, operator: null });
    expect(await list("otto", { company: HOLZ })).toEqual({ holz: null });
  });

  it("leaves out a company that is closed", async () => {
    setState(HOLZ, "closed");
    expect(await list("karl")).toEqual({ old: null });
  });

  it("opens a project only for its company and who takes part", async () => {
    const { GET } = route.submit;
    const open = async (person: Person, name: keyof typeof PROJECTS) => {
      as(person);
      const params = { params: { id: PROJECTS[name] } };
      return (await GET(request("x"), params)).status;
    };
    const TABLE: Record<Person, Record<keyof typeof PROJECTS, number>> = {
      olga: { old: 200, operator: 200, holz: 403, dach: 403 },
      hanna: { old: 403, operator: 403, holz: 200, dach: 200 },
      dora: { old: 403, operator: 403, holz: 403, dach: 200 },
      otto: { old: 200, operator: 200, holz: 200, dach: 403 },
      karl: { old: 200, operator: 403, holz: 200, dach: 403 },
    };
    for (const person of Object.keys(TABLE) as Person[]) {
      for (const name of Object.keys(PROJECTS) as (keyof typeof PROJECTS)[]) {
        expect(await open(person, name), `${person}: ${name}`).toBe(
          TABLE[person][name]
        );
      }
    }
  });

  it("nobody changes or deletes a project of another company", async () => {
    const { PUT, DELETE } = route.submit;
    as("olga");
    const params = { params: { id: PROJECTS.holz, locale: "at-AT" } };
    const change = await PUT(
      request("x", { method: "PUT", body: { title: "Neu" } }),
      params as never
    );
    expect(change.status).toBe(403);
    const remove = await DELETE(
      request("x", { method: "DELETE" }),
      params as never
    );
    expect(remove.status).toBe(403);
    expect(db.of("Submit").get(PROJECTS.holz)!.title).toBe("holz");
  });

  it("says who somebody is in the company of a project", async () => {
    const { GET } = route.projectMe;
    as("hanna");
    const ask = async (name: keyof typeof PROJECTS) =>
      answer(await GET(request("x"), { params: { id: PROJECTS[name] } }));
    expect((await ask("dach")).body.data).toMatchObject({
      isAdmin: false,
      company: { id: DACH },
      mayChooseCompany: false,
    });
    expect((await ask("operator")).status).toBe(403);
  });

  it("names the companies of a person, also in a closed one", async () => {
    const { GET } = route.me;
    const ask = async (person: Person, options = {}) => {
      as(person);
      return (await answer(await GET(request("me", options)))).body.data;
    };
    const otto = await ask("otto");
    expect(otto.companies.map(({ id }: any) => id)).toEqual(["synergie", HOLZ]);
    expect(otto.mayChooseCompany).toBe(true);
    expect((await ask("hanna")).companies).toHaveLength(1);
    expect((await ask("karl")).companies).toEqual([]);
    setState(HOLZ, "closed");
    expect((await ask("hanna")).company).toMatchObject({
      id: HOLZ,
      state: "closed",
    });
    setSwitch(false);
    await context.runAsCompany("synergie", features.clearFeatureCache);
    expect((await ask("otto")).mayChooseCompany).toBe(false);
  });

  it("switches of the operator hold in every company", async () => {
    const { GET } = route.me;
    const known = async (person: Person) => {
      as(person);
      return (await answer(await GET(request("me")))).body.data.features;
    };
    // A company cannot switch on for itself what is about the platform.
    db.of(models.FeatureSettings.modelName).set(`features:${HOLZ}`, {
      _id: `features:${HOLZ}`,
      tenantId: HOLZ,
      features: { offers: { on: true }, subscriptions: { on: true } },
    });
    expect(await known("hanna")).toMatchObject({ companies: {}, offers: {} });
    expect(await known("hanna")).not.toHaveProperty("subscriptions");
    expect(await known("karl")).not.toHaveProperty("companies");
  });

  it("shows only the people of the own company", async () => {
    const { GET: users } = route.users;
    const { GET: search } = route.search;
    const names = async (person: Person, path: string, get: any) => {
      as(person);
      const { body } = await answer(await get(request(path)));
      return body.data.map(({ firstName }: any) => firstName).sort();
    };
    // Karl takes part in a project of Holz.
    expect(await names("hanna", "admin/users?scope=all", users)).toEqual([
      "Hanna",
      "Karl",
      "Otto",
    ]);
    expect(await names("hanna", "admin/users", users)).toEqual([
      "Hanna",
      "Otto",
    ]);
    expect(await names("hanna", "x?searchValue=muster", search)).not.toContain(
      "Olga"
    );
    // The operator does not see who only works elsewhere.
    expect(await names("olga", "admin/users?scope=all", users)).toEqual([
      "Olga",
      "Otto",
    ]);
    // The exact address still finds somebody, for an invitation.
    expect(
      await names("hanna", "x?searchValue=olga@example.com", search)
    ).toEqual(["Olga"]);
  });

  it("rights given in one company count only there", async () => {
    const { PATCH } = route.user;
    as("hanna");
    const give = (person: Person) =>
      PATCH(
        request("x", { method: "PATCH", body: { accessRights: ["all:*"] } }),
        { params: { id: PEOPLE[person]._id } } as never
      );
    // Not a member of Holz; and nothing changes at the operator.
    expect((await give("karl")).status).toBeGreaterThanOrEqual(400);
    expect((await give("olga")).status).toBeGreaterThanOrEqual(400);
    expect(db.of("User").get(PEOPLE.karl._id)!.accessRights).toEqual([]);
    expect(db.of("User").get(PEOPLE.otto._id)!.accessRights).toEqual([
      "all:submits",
    ]);
  });

  describe("creating a company", () => {
    const input = {
      name: "Zaun Muster",
      kind: "subcontractor",
      slug: "zaun",
      adminEmail: "karl@example.com",
    };
    const create = async (person: Person, body: object = input) => {
      as(person);
      const { POST } = route.companies;
      return answer(
        await POST(
          request("operator/companies", { method: "POST", body }),
          locale
        )
      );
    };

    it("makes the first admin and invites them", async () => {
      const { status, body } = await create("olga");
      expect(status).toBe(201);
      const { id: companyId } = body.data.company;
      expect(body.data.mailSent).toBe(true);
      expect(state.mails).toHaveLength(1);
      expect(state.mails[0].to).toBe("karl@example.com");
      expect(state.mails[0].subject).toContain("Zaun Muster");
      expect(
        Array.from(db.of("CompanyMember").values()).filter(
          ({ tenantId }) => tenantId === companyId
        )
      ).toMatchObject([{ accessRights: ["all:*"], active: true }]);
      // Karl is admin there, the operator is not.
      const { GET } = route.me;
      as("karl");
      const me = await answer(await GET(request("me")));
      expect(me.body.data).toMatchObject({
        isAdmin: true,
        company: { id: companyId, name: "Zaun Muster" },
      });
      as("olga");
      expect((await GET(request("me", { company: companyId }))).status).toBe(
        403
      );
    });

    it("refuses wrong input, a used address and everybody else", async () => {
      expect((await create("olga", { ...input, slug: "holz" })).status).toBe(
        409
      );
      const wrong = await create("olga", { ...input, name: "", slug: "www" });
      expect(wrong.status).toBe(400);
      expect(Object.keys(wrong.body.fields).sort()).toEqual(["name", "slug"]);
      expect((await create("hanna")).status).toBe(403);
      expect((await create("otto")).status).toBe(403);
      expect(db.of("Company").size).toBe(2);
      expect(state.mails).toEqual([]);
    });

    it("does nothing while the function is off", async () => {
      setSwitch(false);
      expect((await create("olga")).status).toBe(403);
      expect(db.of("Company").size).toBe(2);
    });
  });
});
