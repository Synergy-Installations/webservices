import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose, { Types } from "mongoose";
import {
  MemoryDb,
  useMemoryDb,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";

/**
 * What a company looks after itself (people, look, address, help) and what
 * the operator may do, with the real routes and models on a database in
 * memory.
 */

// Never connects: `mongoose.connect` is replaced below.
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});

const { state } = vi.hoisted(() => ({
  state: { userId: null as string | null, mails: [] as any[] },
}));
const accountOf = (name: string) => ({
  id: `clerk_${name}`,
  emailAddresses: [
    {
      id: name,
      emailAddress: `${name}@example.com`,
      verification: { status: "verified" },
    },
  ],
  phoneNumbers: [],
  privateMetadata: {},
  publicMetadata: {},
});
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: state.userId }),
  clerkClient: async () => ({
    users: {
      getUserList: async ({ emailAddress }: { emailAddress: string[] }) => ({
        data: ["olga", "hanna", "moni", "karl"]
          .map(accountOf)
          .filter((account) =>
            emailAddress.includes(account.emailAddresses[0].emailAddress)
          ),
      }),
      getUser: async (id: string) => accountOf(id.replace("clerk_", "")),
    },
    invitations: {
      createInvitation: async () => ({
        id: "inv_1",
        url: "https://invite.example",
      }),
      revokeInvitation: async () => undefined,
    },
  }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/sendDashboardMail", () => {
  const send = async (to: string, content: object) => {
    state.mails.push({ to, ...content });
  };
  return { sendDashboardMail: send, default: send };
});

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
const id = (n: number) => String(n).padStart(24, "0");
/** Olga: operator. Hanna and Moni work at Holz. Karl is a customer there. */
const PEOPLE = { olga: id(1), hanna: id(2), moni: id(3), karl: id(4) };
type Person = keyof typeof PEOPLE;
const PROJECT = id(11);
const STEP = id(12);

vi.setConfig({ testTimeout: 30_000 });
vi.spyOn(console, "error").mockImplementation(() => undefined);

let db: MemoryDb;
const load = async () => ({
  companies:
    await import("@com.synergy/frontend-backend-dashboard/platform/companies"),
  context:
    await import("@com.synergy/frontend-backend-dashboard/platform/companyContext"),
  features:
    await import("@com.synergy/frontend-backend-dashboard/platform/featureStore"),
  me: await import("../../../app/[locale]/api/dashboard/me/route"),
  support:
    await import("../../../app/[locale]/api/dashboard/settings/support/route"),
  people:
    await import("../../../app/[locale]/api/dashboard/settings/people/route"),
  person:
    await import("../../../app/[locale]/api/dashboard/settings/people/[id]/route"),
  rights:
    await import("../../../app/[locale]/api/dashboard/admin/users/[id]/route"),
  look: await import("../../../app/[locale]/api/dashboard/settings/look/route"),
  logo: await import("../../../app/[locale]/api/dashboard/settings/look/logo/route"),
  picture:
    await import("../../../app/[locale]/api/company-logo/[companyId]/[file]/route"),
  address:
    await import("../../../app/[locale]/api/dashboard/settings/address/route"),
  lookUp: await import("../../../app/[locale]/api/company-address/route"),
  submit:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
  company:
    await import("../../../app/[locale]/api/dashboard/operator/companies/[id]/route"),
  invite:
    await import("../../../app/[locale]/api/dashboard/operator/companies/[id]/invite/route"),
});
let app: Awaited<ReturnType<typeof load>>;

const put = (model: string, doc: Record<string, any>) => {
  const _id =
    model !== "Company" && typeof doc._id === "string" && doc._id.length === 24
      ? new Types.ObjectId(doc._id)
      : (doc._id ?? new Types.ObjectId());
  db.of(model).set(String(_id), { ...doc, _id });
};
const all = (model: string) => Array.from(db.of(model).values());

const request = (
  method: string,
  path: string,
  {
    company,
    host = "synergie.cc",
    body,
  }: { company?: string; host?: string; body?: unknown } = {}
) =>
  new NextRequest(`https://${host}/at-AT/api/dashboard/${path}`, {
    method,
    headers: { host, ...(company ? { "x-company": company } : {}) },
    ...(body === undefined
      ? {}
      : {
          body: body instanceof Uint8Array ? body : JSON.stringify(body),
        }),
  } as ConstructorParameters<typeof NextRequest>[1]);

/** Calls a route as this person and gives back status and answer. */
const ask = async (
  person: Person | null,
  route: (req: NextRequest, context: any) => Promise<Response>,
  req: NextRequest,
  params: object = {}
) => {
  state.userId = person && `clerk_${person}`;
  const response = await route(req, { params: { locale: "at-AT", ...params } });
  return { status: response.status, ...(await response.json()) };
};

const setSwitches = async (...keys: string[]) => {
  db.of("CompanySettings").set("features", {
    _id: "features",
    features: Object.fromEntries(
      ["companies", ...keys].map((key) => [key, { on: true, config: {} }])
    ),
  });
  for (const company of ["synergie", HOLZ, DACH]) {
    await app.context.runAsCompany(company, app.features.clearFeatureCache);
  }
};
const protocolOf = (company: string) =>
  all("AuditLog").filter(({ tenantId }) => tenantId === company);

beforeAll(async () => {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  app = await load();
  const models = await Promise.all([
    import("@com.synergy/frontend-backend-dashboard/user"),
    import("@com.synergy/frontend-backend-dashboard/submit"),
    import("@com.synergy/frontend-backend-dashboard/step"),
    import("@com.synergy/frontend-backend-dashboard/chat"),
    import("@com.synergy/frontend-backend-dashboard/vault"),
    import("@com.synergy/frontend-backend-dashboard/invitation"),
    import("@com.synergy/frontend-backend-dashboard/team"),
    import("@com.synergy/frontend-backend-dashboard/auditLog"),
    import("@com.synergy/frontend-backend-dashboard/accessRequest"),
    import("@com.synergy/frontend-backend-dashboard/montageTeamApplication"),
    import("@com.synergy/frontend-backend-dashboard/models/company"),
    import("@com.synergy/frontend-backend-dashboard/models/companyMember"),
    import("@com.synergy/frontend-backend-dashboard/models/companySettings"),
    import("@com.synergy/frontend-backend-dashboard/models/supportAccess"),
    import("@com.synergy/frontend-backend-dashboard/models/guestAssignment"),
    import("@com.synergy/frontend-backend-dashboard/models/domainClaim"),
    import("@com.synergy/frontend-backend-dashboard/models/rateLimitCounter"),
    import("@com.synergy/frontend-backend-dashboard/models/task"),
    import("@com.synergy/frontend-backend-dashboard/models/notice"),
    import("@com.synergy/frontend-backend-dashboard/models/assistantChat"),
    import("@com.synergy/frontend-backend-dashboard/models/assistantPastChat"),
    import("@com.synergy/frontend-backend-dashboard/models/assistantUpload"),
    import("@com.synergy/frontend-backend-dashboard/models/fileRemoval"),
  ]);
  db = useMemoryDb(models.map((entry) => entry.default as any));
}, 60_000);

beforeEach(async () => {
  db.clear();
  state.mails = [];
  app.companies.clearCompanyCache();
  for (const [name, _id] of Object.entries(PEOPLE)) {
    put("User", {
      _id,
      createdUserAuthId: `clerk_${name}`,
      firstName: name,
      lastName: "Muster",
      emailAddress: `${name}@example.com`,
      accessRights: name === "olga" ? ["all:*"] : [],
      accessRightsSyncedAt: new Date(),
      montageTeamId: null,
      createdAt: new Date(),
    });
  }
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
  const member = (person: Person, accessRights: string[]) =>
    put("CompanyMember", {
      tenantId: HOLZ,
      userId: new Types.ObjectId(PEOPLE[person]),
      accessRights,
      montageTeamId: null,
      active: true,
      createdAt: new Date(),
    });
  member("hanna", ["all:*"]);
  member("moni", ["all:submits"]);
  const moni = { userUid: PEOPLE.moni, rights: ["read", "write"] };
  put("Submit", {
    _id: PROJECT,
    tenantId: HOLZ,
    title: "Carport",
    data: {},
    members: [moni],
    emailAddress: "karl@example.com",
    createdAt: new Date(),
  });
  put("Step", {
    _id: STEP,
    tenantId: HOLZ,
    submitId: new Types.ObjectId(PROJECT),
    members: [moni],
    assigneeId: new Types.ObjectId(PEOPLE.moni),
  });
  await setSwitches("supportAccess", "companyAddresses");
});

describe("access for help", () => {
  const grant = (level?: string) =>
    ask(
      "hanna",
      app.support.POST,
      request("POST", "settings/support", { body: { days: 1, level } })
    );
  const openProject = (person: Person) =>
    ask(person, app.submit.GET as any, request("GET", `submits/${PROJECT}`), {
      id: PROJECT,
    });

  it("an admin of SYNERGIE sees nothing of a company until it lets them in", async () => {
    expect((await openProject("olga")).status).toBe(403);
    const there = { company: HOLZ };
    expect(
      (await ask("olga", app.me.GET, request("GET", "me", there))).status
    ).toBe(403);

    expect((await grant()).status).toBe(200);
    expect((await openProject("olga")).status).toBe(200);
    const me = await ask("olga", app.me.GET, request("GET", "me", there));
    expect(me.data).toMatchObject({
      isAdmin: true,
      company: { id: HOLZ },
      support: { level: "read" },
    });
    // Only this one, and only for admins of SYNERGIE.
    expect(
      (await ask("olga", app.me.GET, request("GET", "me", { company: DACH })))
        .status
    ).toBe(403);
    expect(
      (await ask("karl", app.me.GET, request("GET", "me", there))).status
    ).toBe(403);

    const ended = await ask(
      "hanna",
      app.support.DELETE,
      request("DELETE", "settings/support")
    );
    expect(ended.data.running).toBeNull();
    expect((await openProject("olga")).status).toBe(403);
  });

  it("ends by itself", async () => {
    await grant();
    const [access] = all("SupportAccess");
    db.of("SupportAccess").set(String(access._id), {
      ...access,
      until: new Date(Date.now() - 1000),
    });
    expect((await openProject("olga")).status).toBe(403);
  });

  it("„nur ansehen“ changes nothing, „auch ändern“ not the people", async () => {
    const there = { company: HOLZ };
    const paint = () =>
      ask(
        "olga",
        app.look.PUT,
        request("PUT", "settings/look", {
          ...there,
          body: { color: "#1a5f7a", accentColor: "" },
        })
      );
    const makeAdmin = () =>
      ask(
        "olga",
        app.rights.PATCH,
        request("PATCH", `admin/users/${PEOPLE.moni}`, {
          ...there,
          body: { accessRights: ["all:*"] },
        }),
        { id: PEOPLE.moni }
      );
    await grant("read");
    expect(await paint()).toMatchObject({
      status: 403,
      code: "SUPPORT_READ_ONLY",
    });
    await grant("write");
    expect((await paint()).status).toBe(200);
    expect(await makeAdmin()).toMatchObject({
      status: 403,
      code: "SUPPORT_NOT_ALLOWED",
    });
    // Nor can they stay longer than allowed.
    expect(
      await ask(
        "olga",
        app.support.POST,
        request("POST", "settings/support", { ...there, body: { days: 7 } })
      )
    ).toMatchObject({ status: 403, code: "SUPPORT_NOT_ALLOWED" });
  });

  it("every visit stands in the protocol of the company", async () => {
    await grant();
    await openProject("olga");
    await openProject("olga");
    const visits = protocolOf(HOLZ).filter(({ label }) =>
      String(label).includes("Hilfe")
    );
    expect(visits.map(({ actor }) => String(actor.dbUserId))).toEqual([
      PEOPLE.hanna,
      PEOPLE.olga,
    ]);
    expect(visits[1]).toMatchObject({ submitId: expect.anything() });
    expect(protocolOf("synergie")).toEqual([]);
    // People of the company itself are not noted.
    await openProject("moni");
    expect(protocolOf(HOLZ)).toHaveLength(2);
  });

  it("a company can end it also when it may only read", async () => {
    await grant();
    db.of("Company").get(HOLZ)!.state = "readOnly";
    app.companies.clearCompanyCache();
    await setSwitches();
    const { status } = await ask(
      "hanna",
      app.support.DELETE,
      request("DELETE", "settings/support")
    );
    expect(status).toBe(200);
    expect(all("SupportAccess")[0].endedAt).toBeInstanceOf(Date);
  });
});

describe("„Personen“", () => {
  const remove = (person: Person, who: Person) =>
    ask(
      person,
      app.person.DELETE,
      request("DELETE", `settings/people/${PEOPLE[who]}`),
      { id: PEOPLE[who] }
    );

  it("whoever is removed gets nowhere in this company any more", async () => {
    expect((await remove("moni", "hanna")).status).toBe(403);
    const { status, data } = await remove("hanna", "moni");
    expect(status).toBe(200);
    expect(data).toMatchObject({
      projects: 1,
      people: [{ firstName: "hanna" }],
    });
    expect(db.of("Submit").get(PROJECT)!.members).toEqual([]);
    expect(db.of("Step").get(STEP)).toMatchObject({
      members: [],
      assigneeId: null,
    });
    expect(
      (
        await ask(
          "moni",
          app.submit.GET as any,
          request("GET", `submits/${PROJECT}`),
          { id: PROJECT }
        )
      ).status
    ).toBe(403);
    expect(
      protocolOf(HOLZ)
        .map(({ entityType }) => entityType)
        .sort()
    ).toEqual(["step", "submit", "user"]);
  });

  it("the last admin stays", async () => {
    expect(await remove("hanna", "hanna")).toMatchObject({
      status: 400,
      error: "LAST_ADMIN",
    });
  });

  it("invites somebody once, as what was chosen", async () => {
    const invite = (body: object) =>
      ask(
        "hanna",
        app.people.POST,
        request("POST", "settings/people", { body })
      );
    const wrong = await invite({ emailAddress: "x", template: "all" });
    expect(Object.keys(wrong.fields).sort()).toEqual([
      "emailAddress",
      "template",
    ]);
    const karl = { emailAddress: "Karl@Example.com ", template: "office" };
    const { status, data } = await invite(karl);
    expect(status).toBe(201);
    expect(data.mailSent).toBe(true);
    expect(data.people).toHaveLength(3);
    expect(state.mails).toMatchObject([
      { to: "karl@example.com", subject: "Einladung zu „Holz Muster“" },
    ]);
    expect(state.mails[0].text).toContain("https://holz.synergie.cc/at-AT/");
    expect((await invite(karl)).fields.emailAddress).toContain("schon");
  });
});

describe("logo and colours", () => {
  it("are shown to everybody of the company, the picture to everybody", async () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/><script>1</script></svg>'
    );
    const saved = await ask(
      "hanna",
      app.logo.PUT,
      request("PUT", "settings/look/logo", { body: svg })
    );
    expect(saved.status).toBe(200);
    const { logo } = saved.data;
    const me = await ask("moni", app.me.GET, request("GET", "me"));
    expect(me.data.look.logo).toBe(logo);
    expect(me.data.companies).toMatchObject([{ id: HOLZ, logo }]);

    state.userId = null;
    const picture = await app.picture.GET(request("GET", "x"), {
      params: { companyId: HOLZ, file: logo },
    });
    expect(picture.headers.get("content-type")).toBe("image/svg+xml");
    expect(picture.headers.get("content-security-policy")).toContain("sandbox");
    expect(await picture.text()).not.toContain("script");

    const wrong = await ask(
      "hanna",
      app.logo.PUT,
      request("PUT", "settings/look/logo", {
        body: new TextEncoder().encode("Hallo"),
      })
    );
    expect(wrong.status).toBe(400);
    expect(
      await ask(
        "moni",
        app.logo.DELETE,
        request("DELETE", "settings/look/logo")
      )
    ).toMatchObject({ status: 403 });
  });

  it("a colour nobody can read is refused", async () => {
    const { status, fields } = await ask(
      "hanna",
      app.look.PUT,
      request("PUT", "settings/look", { body: { color: "#ffff00" } })
    );
    expect(status).toBe(400);
    expect(fields.color).toContain("weiße Schrift");
  });
});

describe("the address", () => {
  const change = (slug: string, person: Person = "hanna") =>
    ask(
      person,
      app.address.PUT,
      request("PUT", "settings/address", { body: { slug } })
    );
  const lookUp = async (host: string) => {
    const response = await app.lookUp.GET(
      new NextRequest(
        `https://synergie.cc/at-AT/api/company-address?host=${host}`
      )
    );
    return response.json();
  };

  it("changes for the company only, and the old one goes on", async () => {
    expect((await change("tischler")).data.slug).toBe("tischler");
    expect((await change("admin")).fields.slug).toContain("vergeben");
    expect((await change("dach")).fields.slug).toContain("vergeben");
    expect((await change("zimmerer", "moni")).status).toBe(403);
    expect(await lookUp("holz.synergie.cc")).toEqual({
      kind: "moved",
      slug: "tischler",
    });
    expect(await lookUp("tischler.synergie.cc")).toMatchObject({
      kind: "company",
      name: "Holz Muster",
    });
    expect(protocolOf(HOLZ)[0]).toMatchObject({
      entityType: "companyAddress",
      changes: [{ before: "holz.synergie.cc", after: "tischler.synergie.cc" }],
    });
  });

  it("does not exist for SYNERGIE itself", async () => {
    expect((await change("tischler", "olga")).status).toBe(404);
  });
});

describe("under the own domain of a company", () => {
  const HOST = "portal.holz.example";
  beforeEach(async () => {
    db.of("Company").get(HOLZ)!.domains = [
      { host: HOST, purpose: "dashboard", state: "active" },
    ];
    // Hanna also works at Dach.
    put("CompanyMember", {
      tenantId: DACH,
      userId: new Types.ObjectId(PEOPLE.hanna),
      accessRights: ["all:*"],
      montageTeamId: null,
      active: true,
      createdAt: new Date(),
    });
    put("Submit", {
      _id: id(21),
      tenantId: DACH,
      title: "Dach",
      data: {},
      members: [],
      emailAddress: "",
      createdAt: new Date(),
    });
    app.companies.clearCompanyCache();
  });

  it("there is nothing but this company", async () => {
    const me = await ask(
      "hanna",
      app.me.GET,
      request("GET", "me", { host: HOST })
    );
    expect(me.data).toMatchObject({
      company: { id: HOLZ },
      companies: [{ id: HOLZ }],
      mayChooseCompany: false,
      guestOf: [],
    });
    const other = (host: string) =>
      ask(
        "hanna",
        app.submit.GET as any,
        request("GET", `submits/${id(21)}`, { host }),
        { id: id(21) }
      );
    expect((await other("synergie.cc")).status).toBe(200);
    expect((await other(HOST)).status).toBe(404);
    // Nor the administration of the platform.
    expect(
      (
        await ask(
          "olga",
          app.company.GET,
          request("GET", `operator/companies/${HOLZ}`, { host: HOST }),
          { id: HOLZ }
        )
      ).status
    ).toBe(404);
  });
});

describe("what SYNERGIE does with a company", () => {
  beforeEach(() => {
    // Sums are the business of the database.
    for (const name of [
      "Submit",
      "Step",
      "Asset",
      "Message",
      "CompanyMember",
    ]) {
      vi.spyOn(mongoose.models[name], "aggregate").mockResolvedValue([
        { _id: HOLZ, sum: 2 },
      ] as never);
    }
  });
  const open = (person: Person) =>
    ask(person, app.company.GET, request("GET", `operator/companies/${HOLZ}`), {
      id: HOLZ,
    });
  const change = (body: object) =>
    ask(
      "olga",
      app.company.PATCH,
      request("PATCH", `operator/companies/${HOLZ}`, { body }),
      { id: HOLZ }
    );

  it("sees counts and whom to write to, never what is in there", async () => {
    expect((await open("hanna")).status).toBe(403);
    const { status, data } = await open("olga");
    expect(status).toBe(200);
    expect(data).toMatchObject({
      name: "Holz Muster",
      people: 2,
      projects: 2,
      storage: 6,
      admins: [{ emailAddress: "hanna@example.com" }],
      support: null,
    });
    const text = JSON.stringify(data);
    for (const secret of ["Carport", "karl@example.com", "moni"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("changes the state with a reason, in its own protocol", async () => {
    expect((await change({ state: "closed" })).fields.reason).toBeTruthy();
    const { data } = await change({ state: "readOnly", reason: "Urlaub" });
    expect(data.state).toBe("readOnly");
    expect(protocolOf("synergie")).toMatchObject([
      { entityType: "company", label: "Holz Muster" },
    ]);
    expect(protocolOf(HOLZ)).toEqual([]);
  });

  it("invites an admin again, nobody else", async () => {
    const invite = (adminId: string) =>
      ask(
        "olga",
        app.invite.POST,
        request("POST", `operator/companies/${HOLZ}/invite`, {
          body: { adminId },
        }),
        { id: HOLZ }
      );
    expect((await invite(PEOPLE.moni)).status).toBe(404);
    expect((await invite(PEOPLE.hanna)).data.mailSent).toBe(true);
    expect(state.mails).toHaveLength(1);
    expect(state.mails[0].text).toContain("https://holz.synergie.cc/");
  });
});
