/**
 * „Anmelden mit dem Firmenkonto“ on the real routes, with a copy of Clerk:
 * setting it up, who comes in by themselves, who loses it, and that a
 * message which comes twice or late changes nothing.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  asMember,
  call,
  clerkCalls,
  companyAccounts,
  DACH,
  get,
  goneOrganizations,
  HOLZ,
  inCompany,
  openWorld,
  OPERATOR,
  PEOPLE,
  type Person,
  PROJECTS,
  put,
  resetWorld,
  signUp,
  switchOn,
  ZAUN,
} from "./world";

const { txt, incoming } = vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
  process.env.CLERK_WEBHOOK_SIGNING_SECRET = "not-a-secret";
  return {
    txt: new Map<string, string[]>(),
    incoming: { headers: new Headers() },
  };
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/companies/outside",
  async (original) => ({
    ...(await original<object>()),
    dns: { txt: async (name: string) => txt.get(name) ?? [] },
  })
);
vi.mock("next/headers", () => ({
  headers: () => incoming.headers,
  cookies: () => ({ get: () => undefined }),
}));
vi.mock("svix", () => ({
  Webhook: class {
    verify(body: string, given: Record<string, string>) {
      if (given["svix-signature"] !== "good") throw new Error("Not from Clerk");
      return JSON.parse(body);
    }
  },
}));
vi.setConfig({ testTimeout: 60_000 });

const routes: Record<string, Record<string, unknown>> = {};
let store: typeof import("@com.synergy/frontend-backend-dashboard/portal/signInStore");
beforeAll(async () => {
  await openWorld();
  const api = "../../../app/[locale]/api/dashboard";
  Object.assign(routes, {
    signIn: await import(`${api}/settings/sign-in/route`),
    people: await import(`${api}/settings/people/route`),
    person: await import(`${api}/settings/people/[id]/route`),
    rights: await import(`${api}/admin/users/[id]/route`),
    submit: await import(`${api}/submits/[id]/route`),
    submits: await import(`${api}/submits/route`),
    me: await import(`${api}/me/route`),
    webhook: await import(`${api}/users/webhooks/route`),
  });
  store =
    await import("@com.synergy/frontend-backend-dashboard/portal/signInStore");
}, 180_000);

beforeEach(async () => {
  await resetWorld();
  txt.clear();
  await switchOn(OPERATOR, { companies: {}, singleSignOn: {} });
  for (const company of [HOLZ, DACH, ZAUN]) {
    await switchOn(company, { companies: {}, singleSignOn: {} });
  }
});

const act = (body: object, person: Person = "hanna", more: object = {}) => {
  as(person);
  return call(routes.signIn, {}, { body, ...more });
};
const rules = (body: object, person: Person = "hanna") => {
  as(person);
  return call(routes.signIn, {}, { method: "PUT", body });
};
const company = (key = HOLZ) => get("Company", key)!;
const membership = (person: Person, key = HOLZ) =>
  all("CompanyMember").find(
    ({ tenantId, userId }) =>
      tenantId === key && String(userId) === PEOPLE[person]
  );

/** Every step of an admin, up to a connection that works. */
const setUp = async () => {
  await act({ action: "domain", domain: "holz.example" });
  const { token } = company().signIn;
  txt.set("_synergie.holz.example", [`synergie-verify=${token}`]);
  await act({ action: "check" });
  await act({ action: "provider", provider: "microsoft" });
  await act({ action: "metadata", metadataUrl: "https://id.example/meta" });
  const { status, body } = await act({ action: "activate" });
  expect({ status, stage: body.data?.stage }).toEqual({
    status: 200,
    stage: "active",
  });
};

/** What Clerk reports. `at` it is already done there. */
const tell = async (type: string, data: object, signature = "good") => {
  incoming.headers = new Headers({
    "svix-id": "msg_1",
    "svix-timestamp": "1",
    "svix-signature": signature,
  });
  as(null);
  return call(routes.webhook, {}, { body: { type, data } });
};
const joins = (key: string, organizationId = "org_1", connection = {}) => {
  companyAccounts.set(key, {
    connectionId: "samlc_1",
    domain: "holz.example",
    organizationIds: [organizationId],
    ...connection,
  });
  return tell("organizationMembership.created", {
    organization: { id: organizationId },
    public_user_data: { user_id: key },
  });
};
const leaves = (key: string) => {
  const known = companyAccounts.get(key);
  if (known) known.organizationIds = [];
  return tell("organizationMembership.deleted", {
    organization: { id: "org_1" },
    public_user_data: { user_id: key },
  });
};
const memberOf = (key: string, id = HOLZ) => {
  const user = all("User").find((doc) => doc.createdUserAuthId === key);
  return all("CompanyMember").find(
    ({ tenantId, userId }) =>
      tenantId === id && String(userId) === String(user?._id)
  );
};

describe("setting it up", () => {
  it("asks for one step after the other", async () => {
    // Nothing at Clerk before the domain is proved.
    expect((await act({ action: "provider", provider: "google" })).status).toBe(
      400
    );
    await act({ action: "domain", domain: "@Holz.Example" });
    expect(company().signIn.domain).toBe("holz.example");
    const early = await act({ action: "check" });
    expect(early.status).toBe(400);
    expect(early.body.fields.entry).toContain("noch nicht zu sehen");
    expect((await act({ action: "provider", provider: "google" })).status).toBe(
      400
    );
    expect(clerkCalls).toEqual([]);

    await setUp();
    expect(clerkCalls.map(({ what }) => what)).toEqual([
      "createOrganization",
      "createSamlConnection",
      "updateSamlConnection",
      "updateSamlConnection",
    ]);
    expect(clerkCalls[1].with).toMatchObject({
      domain: "holz.example",
      organizationId: "org_1",
      provider: "saml_microsoft",
    });
    expect(company().clerkOrganizationId).toBe("org_1");
    // Whoever is there stays; nobody got a right at Clerk.
    expect(membership("hugo")!.active).toBe(true);
  });

  it("gives a domain to one company only, whoever proved it first", async () => {
    await setUp();
    await act({ action: "domain", domain: "holz.example" }, "zita");
    const { token } = company(ZAUN).signIn;
    txt.set("_synergie.holz.example", [`synergie-verify=${token}`]);
    const { status, body } = await act({ action: "check" }, "zita");
    expect(status).toBe(400);
    expect(body.fields.entry).toContain("andere Firma");
    expect(company(ZAUN).signIn.provenAt).toBeNull();
  });

  it("is for admins, with the function and the plan", async () => {
    expect(
      (await act({ action: "domain", domain: "x.example" }, "hugo")).status
    ).toBe(403);
    // Naming another company does not open it.
    expect([403, 404]).toContain(
      (
        await act({ action: "domain", domain: "x.example" }, "zita", {
          company: HOLZ,
        })
      ).status
    );
    expect(
      (await act({ action: "domain", domain: "x.example" }, "olga")).status
    ).toBe(404);
    await switchOn(HOLZ, { companies: {} });
    expect((await act({ action: "domain", domain: "x.example" })).status).toBe(
      404
    );
    expect(company().signIn).toBeUndefined();
  });

  it("refuses what is no domain and no address", async () => {
    for (const domain of ["", "holz", "a b.at", "https://holz.at/x"]) {
      expect((await act({ action: "domain", domain })).status).toBe(400);
    }
    await setUp();
    for (const metadataUrl of ["http://id.example/x", "id.example", ""]) {
      expect((await act({ action: "metadata", metadataUrl })).status).toBe(400);
    }
  });

  it("ends without anybody losing the company", async () => {
    await setUp();
    await joins("clerk_hugo");
    as("hanna");
    const { status, body } = await call(
      routes.signIn,
      {},
      { method: "DELETE" }
    );
    expect(status).toBe(200);
    expect(body.data.stage).toBe("domain");
    expect(company().clerkOrganizationId).toBeUndefined();
    expect(clerkCalls.slice(-2).map(({ what }) => what)).toEqual([
      "deleteSamlConnection",
      "deleteOrganization",
    ]);
    // Clerk then reports that everybody left the organization.
    await leaves("clerk_hugo");
    await tell("organization.deleted", { id: "org_1" });
    expect(membership("hugo")!.active).toBe(true);
  });
});

describe("somebody new with an account of the company", () => {
  beforeEach(setUp);

  it("becomes a member by themselves, with the chosen role", async () => {
    await rules({ role: "office", only: false, emergencyIds: [] });
    signUp("clerk_nora", "nora@holz.example");
    expect((await joins("clerk_nora")).status).toBe(200);
    expect(memberOf("clerk_nora")).toMatchObject({
      active: true,
      viaCompany: true,
    });
    expect(memberOf("clerk_nora")!.accessRights).toContain("submit:*");
    expect(memberOf("clerk_nora")!.accessRights).not.toContain("all:*");
    // The same message again, after an admin changed the rights.
    memberOf("clerk_nora")!.accessRights = [];
    await joins("clerk_nora");
    expect(memberOf("clerk_nora")!.accessRights).toEqual([]);
    expect(
      all("CompanyMember").filter(({ tenantId }) => tenantId === HOLZ)
    ).toHaveLength(3);
  });

  it("gets into no other company", async () => {
    signUp("clerk_nora", "nora@holz.example");
    await joins("clerk_nora");
    expect(memberOf("clerk_nora", DACH)).toBeUndefined();
    expect(memberOf("clerk_nora", ZAUN)).toBeUndefined();
  });

  it("does not become one through an account of somebody else's", async () => {
    signUp("clerk_eva", "eva@other.example");
    // Only invited at Clerk, signed in with a password or another company.
    await joins("clerk_eva", "org_1", {
      connectionId: "samlc_other",
      domain: "other.example",
    });
    expect(memberOf("clerk_eva")).toBeUndefined();
    // An organization we do not know.
    await joins("clerk_eva", "org_unknown");
    expect(memberOf("clerk_eva")).toBeUndefined();
  });

  it("believes Clerk, not the message", async () => {
    signUp("clerk_nora", "nora@holz.example");
    await joins("clerk_nora");
    await leaves("clerk_nora");
    // The first message comes once more, late.
    await tell("organizationMembership.created", {
      organization: { id: "org_1" },
      public_user_data: { user_id: "clerk_nora" },
    });
    expect(memberOf("clerk_nora")!.active).toBe(false);
    // And one that is not from Clerk at all.
    companyAccounts.get("clerk_nora")!.organizationIds = ["org_1"];
    const forged = await tell(
      "organizationMembership.created",
      {
        organization: { id: "org_1" },
        public_user_data: { user_id: "clerk_nora" },
      },
      "bad"
    );
    expect(forged.status).toBe(400);
    expect(memberOf("clerk_nora")!.active).toBe(false);
  });

  it("stays outside if an admin took them out", async () => {
    signUp("clerk_nora", "nora@holz.example");
    await joins("clerk_nora");
    const id = String(memberOf("clerk_nora")!.userId);
    as("hanna");
    expect(
      (await call(routes.person, { id }, { method: "DELETE" })).status
    ).toBe(200);
    await joins("clerk_nora");
    expect(memberOf("clerk_nora")!.active).toBe(false);
  });

  it("does not come in when the function is off", async () => {
    await switchOn(HOLZ, { companies: {} });
    signUp("clerk_nora", "nora@holz.example");
    await joins("clerk_nora");
    expect(memberOf("clerk_nora")).toBeUndefined();
  });
});

describe("somebody who lost the account of the company", () => {
  beforeEach(setUp);

  it("is out at once, also of the projects, and can come back", async () => {
    get("Submit", PROJECTS.holz)!.members.push(
      asMember("hugo", ["read", "write"])
    );
    await joins("clerk_hugo");
    expect(membership("hugo")!.viaCompany).toBe(true);
    await leaves("clerk_hugo");
    expect(membership("hugo")).toMatchObject({ active: false });
    expect(
      get("Submit", PROJECTS.holz)!.members.map(
        ({ userAuthId }: { userAuthId: string }) => userAuthId
      )
    ).not.toContain("clerk_hugo");
    as("hugo");
    expect(
      [401, 403, 404].includes(
        (await call(routes.submit, { id: PROJECTS.holz })).status
      )
    ).toBe(true);
    await joins("clerk_hugo");
    expect(membership("hugo")!.active).toBe(true);
  });

  it("keeps what they have in other companies", async () => {
    put("CompanyMember", {
      tenantId: ZAUN,
      userId: get("User", PEOPLE.hugo)!._id,
      accessRights: [],
      montageTeamId: null,
      active: true,
      createdAt: new Date(),
    });
    await joins("clerk_hugo");
    await leaves("clerk_hugo");
    expect(membership("hugo", ZAUN)!.active).toBe(true);
  });

  it("stays if the company had no admin left", async () => {
    await joins("clerk_hanna");
    await leaves("clerk_hanna");
    expect(membership("hanna")!.active).toBe(true);
  });

  it("stays if somebody deleted the whole organization at Clerk", async () => {
    await joins("clerk_hugo");
    goneOrganizations.add("org_1");
    // Everybody is reported to have left, before the organization is.
    await leaves("clerk_hugo");
    expect(membership("hugo")!.active).toBe(true);
    expect(company().clerkOrganizationId).toBeUndefined();
  });

  it("does not touch who was invited and never had one", async () => {
    await leaves("clerk_hugo");
    expect(membership("hugo")!.active).toBe(true);
  });
});

describe("only with the account of the company", () => {
  beforeEach(setUp);
  const ONLY = {
    role: "installer",
    only: true,
    emergencyIds: [PEOPLE.hanna],
  };

  it("needs somebody who did it, and an admin with another way in", async () => {
    expect((await rules(ONLY)).body.fields.only).toContain("erst, wenn");
    await joins("clerk_hugo");
    expect((await rules({ ...ONLY, emergencyIds: [] })).status).toBe(400);
    expect((await rules({ ...ONLY, emergencyIds: [PEOPLE.hugo] })).status).toBe(
      400
    );
    expect((await rules(ONLY)).status).toBe(200);
  });

  it("shuts out everybody else, also as a participant", async () => {
    signUp("clerk_nora", "nora@holz.example");
    await joins("clerk_nora");
    get("Submit", PROJECTS.holz)!.members.push(
      asMember("hugo", ["read", "write"])
    );
    as("hugo");
    expect((await call(routes.submit, { id: PROJECTS.holz })).status).toBe(200);
    expect((await rules(ONLY)).status).toBe(200);
    expect(membership("hugo")!.isShutOut).toBe(true);

    as("hugo");
    for (const [route, params] of [
      [routes.submit, { id: PROJECTS.holz }],
      [routes.submits, {}],
      [routes.me, {}],
    ] as const) {
      const { status, body } = await call(route, params, { company: HOLZ });
      expect({ status, code: body.code }).toEqual({
        status: 403,
        code: "COMPANY_SIGN_IN",
      });
    }
    // The admin with the other way in, and who came with the account.
    as("hanna");
    expect((await call(routes.submit, { id: PROJECTS.holz })).status).toBe(200);
    // The customer of the project belongs to nobody's company.
    as("kira");
    expect((await call(routes.submit, { id: PROJECTS.holz })).status).toBe(200);

    // Signed in with it: open again.
    await joins("clerk_hugo");
    as("hugo");
    expect((await call(routes.submit, { id: PROJECTS.holz })).status).toBe(200);
  });

  it("also counts for who is invited afterwards", async () => {
    await joins("clerk_hanna");
    await rules(ONLY);
    as("hanna");
    const { status } = await call(
      routes.people,
      {},
      {
        body: {
          emailAddress: "karl@example.com",
          template: "installer",
          montageTeamId: null,
        },
      }
    );
    expect(status).toBe(201);
    expect(membership("karl")).toMatchObject({ active: true, isShutOut: true });
  });

  it("always leaves an admin another way in", async () => {
    await joins("clerk_hugo");
    membership("hugo")!.accessRights = ["all:*"];
    await rules({ ...ONLY, emergencyIds: [PEOPLE.hanna] });
    // Hanna loses all rights: Hugo is the one from now on.
    as("hugo");
    expect(
      (
        await call(
          routes.rights,
          { id: PEOPLE.hanna },
          { method: "PATCH", body: { accessRights: [] } }
        )
      ).status
    ).toBe(200);
    expect(company().signIn.emergencyIds.map(String)).toEqual([PEOPLE.hugo]);
    expect(membership("hanna")!.isShutOut).toBe(true);
  });

  it("opens again when it is switched off, or the organization is gone", async () => {
    await joins("clerk_hanna");
    await rules(ONLY);
    expect(membership("hugo")!.isShutOut).toBe(true);
    await rules({ ...ONLY, only: false });
    expect(membership("hugo")!.isShutOut).toBeUndefined();
    await rules(ONLY);
    await tell("organization.deleted", { id: "org_1" });
    expect(membership("hugo")!.isShutOut).toBeUndefined();
    expect((await inCompany(HOLZ, store.loadSignIn)).signIn).toBeNull();
  });
});
