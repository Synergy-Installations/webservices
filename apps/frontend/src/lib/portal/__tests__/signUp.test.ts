import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  call,
  DACH,
  get,
  HOLZ,
  inCompany,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  PROJECTS,
  resetWorld,
  signUp,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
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
vi.setConfig({ testTimeout: 30_000 });

const load = async () => ({
  me: await import("../../../app/[locale]/api/dashboard/me/route"),
  signUp:
    await import("../../../app/[locale]/api/dashboard/company-sign-up/route"),
  start:
    await import("../../../app/[locale]/api/dashboard/company-start/route"),
  submits: await import("../../../app/[locale]/api/dashboard/submits/route"),
  step: await import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/route"),
  steps:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/steps/route"),
  submit:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
  offers:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/offers/route"),
  invitations:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/invitations/route"),
  operatorCompany:
    await import("../../../app/[locale]/api/dashboard/operator/companies/[id]/route"),
  usage: await import("@com.synergy/frontend-backend-dashboard/billing/usage"),
});
let route: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(resetWorld);

const FORM = {
  name: "Zimmerei Neu GmbH",
  kind: "subcontractor",
  street: "Musterweg 3",
  postalCode: "1010",
  city: "Musterstadt",
  uid: "",
};
const start = (over: object = {}, ask: object = {}) =>
  call(route.signUp, {}, { body: { ...FORM, ...over }, ...ask });

describe("setting up a company of one's own", () => {
  it("makes the person its admin and nobody else", async () => {
    as("karl");
    const { status, body } = await start();
    expect(status).toBe(201);
    const { id } = body.data;
    expect(get("Company", id)).toMatchObject({
      name: "Zimmerei Neu GmbH",
      slug: "zimmerei-neu",
      state: "active",
      signedUp: true,
    });
    const members = all("CompanyMember").filter((m) => m.tenantId === id);
    expect(members).toHaveLength(1);
    expect(String(members[0].userId)).toBe(PEOPLE.karl);
    expect(members[0].accessRights).toEqual(["all:*"]);
    // The letterhead is filled in already.
    expect(get("FeatureSettings", `company:${id}`)).toMatchObject({
      tenantId: id,
      street: "Musterweg 3",
      city: "Musterstadt",
    });
    // The operator hears about it, without anything of what is in there.
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe("Neue Firma: Zimmerei Neu GmbH");
    expect(mails[0].text).not.toContain("karl@example.com");
    const me = await call(route.me, {}, { company: id });
    expect(me.body.data).toMatchObject({ isAdmin: true, company: { id } });
  });

  it("also works for somebody who is only a guest, and changes nothing there", async () => {
    as("kira");
    expect((await start()).status).toBe(201);
    const { body } = await call(route.submits);
    expect(body.data.map(({ title }: any) => title)).toEqual(["Projekt holz"]);
  });

  it("needs a confirmed address, the switch and a sensible form", async () => {
    signUp("clerk_new", "");
    const { clerk } = await import("./world");
    const users = (await clerk.clerkClient()).users;
    expect((await users.getUser("clerk_nobody")).emailAddresses).toEqual([]);
    signUp("clerk_nobody", "x@example.com");
    const spy = vi.spyOn(clerk, "clerkClient").mockResolvedValue({
      users: {
        ...users,
        getUser: async () => ({
          ...(await users.getUser("clerk_nobody")),
          emailAddresses: [
            {
              id: "1",
              emailAddress: "x@example.com",
              verification: { status: "unverified" },
            },
          ],
        }),
      },
    } as never);
    const refused = await start();
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("EMAIL_NOT_CONFIRMED");
    spy.mockRestore();

    as("karl");
    const wrong = await start({ name: " ", kind: "operator", uid: "x" });
    expect(wrong.status).toBe(400);
    expect(Object.keys(wrong.body.fields).sort()).toEqual([
      "kind",
      "name",
      "uid",
    ]);
    // Not under the own domain of a company.
    expect((await start({}, { host: "portal.dach.example" })).status).toBe(404);
    await switchOn(OPERATOR, { companies: {} });
    expect((await start()).status).toBe(404);
    as(null);
    expect((await start()).status).toBe(401);
    expect(all("Company")).toHaveLength(3);
  });

  it("only so many per person, also at the same moment", async () => {
    await switchOn(OPERATOR, {
      companies: {},
      companySignUp: { maxPerPerson: 2 },
    });
    as("karl");
    const answers = await Promise.all([start(), start(), start()]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 201, 403]);
    const slugs = all("Company").map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect((await start()).body.code).toBe("TOO_MANY");
    expect((await call(route.signUp)).body.data.problem).toMatch(/so viele/);
    // Companies the operator created do not count.
    as("hanna");
    expect((await start()).status).toBe(201);
  });

  it("waits for the operator if they want that", async () => {
    await switchOn(OPERATOR, {
      companies: {},
      companySignUp: { needsRelease: true },
    });
    as("karl");
    const { id, awaitsRelease } = (await start()).body.data;
    expect(awaitsRelease).toBe(true);
    const tab = { company: id };
    expect((await call(route.me, {}, tab)).body.data.awaitsRelease).toBe(true);
    // Reads, but changes nothing.
    expect((await call(route.start, {}, tab)).status).toBe(200);
    const early = await call(route.start, {}, { ...tab, method: "POST" });
    expect(early.body.code).toBe("COMPANY_READ_ONLY");
    // Not even its own admin can let it in.
    const release = {
      method: "PATCH",
      body: { state: "active", reason: "ok" },
    };
    expect((await call(route.operatorCompany, { id }, release)).status).toBe(
      403
    );
    as("olga");
    mails.length = 0;
    expect((await call(route.operatorCompany, { id }, release)).status).toBe(
      200
    );
    expect(mails.map(({ to }) => to)).toEqual(["karl@example.com"]);
    as("karl");
    const me = (await call(route.me, {}, tab)).body.data;
    expect(me.awaitsRelease).toBeUndefined();
    expect(
      (await call(route.start, {}, { ...tab, method: "POST" })).status
    ).toBe(200);
  });
});

describe("the sample project and „So geht’s los“", () => {
  const tab = { company: DACH };
  const make = async () => {
    as("dora");
    const { body } = await call(route.start, {}, { ...tab, method: "POST" });
    return body.data.sampleId as string;
  };

  it("is there once, is marked and counts nowhere", async () => {
    const before = await inCompany(DACH, () => route.usage.usedOf("projects"));
    const sampleId = await make();
    expect(await make()).toBe(sampleId);
    expect(get("Submit", sampleId)).toMatchObject({
      tenantId: DACH,
      isSample: true,
    });
    const { body } = await call(route.submits, {}, tab);
    const sample = body.data.find(({ _id }: any) => _id === sampleId);
    expect(sample.isSample).toBe(true);
    expect(await inCompany(DACH, () => route.usage.usedOf("projects"))).toBe(
      before
    );
    // It is not the first project.
    const done = (await call(route.start, {}, tab)).body.data.done;
    expect(done.project).toBe(true);
    get("Submit", PROJECTS.dach)!.tenantId = HOLZ;
    expect((await call(route.start, {}, tab)).body.data.done.project).toBe(
      false
    );
  });

  it("lets people try things, but nothing leaves it", async () => {
    await switchOn(DACH, { offers: {}, stepTasks: {} });
    const id = await make();
    mails.length = 0;
    const { body } = await call(route.steps, { id });
    expect(body.data.steps).toHaveLength(4);
    const step = body.data.steps[0];
    const renamed = await call(
      route.step,
      { id, stepId: step._id },
      { method: "PUT", body: { title: "Neu" } }
    );
    expect(renamed.status).toBe(200);
    for (const [name, method] of [
      ["offers", "POST"],
      ["invitations", "POST"],
      ["submit", "PUT"],
    ] as const) {
      const answer = await call(
        route[name],
        { id },
        {
          method,
          body: { emailAddress: "x@example.com" },
          path: `submits/${id}/${name === "submit" ? "" : name}`,
        }
      );
      expect([name, answer.status]).toEqual([name, 409]);
    }
    expect(mails).toEqual([]);
  });

  it("goes with one click, only by an admin, and leaves nothing", async () => {
    const id = await make();
    as("dirk");
    const ask = { ...tab, method: "DELETE" };
    expect((await call(route.start, {}, ask)).status).toBe(403);
    // Somebody else's sample stays.
    as("hanna");
    await call(route.start, {}, { company: HOLZ, method: "DELETE" });
    expect(get("Submit", id)).toBeDefined();
    as("dora");
    const { body } = await call(route.start, {}, ask);
    expect(body.data.sampleId).toBeNull();
    expect(get("Submit", id)).toBeUndefined();
    for (const model of ["Step", "Chat", "Message", "Vault"]) {
      expect(all(model)).toEqual([]);
    }
    expect(get("Submit", PROJECTS.dach)).toBeDefined();
  });

  it("the list ticks itself off and can be put away", async () => {
    as("hanna");
    const holz = { company: HOLZ };
    const { data } = (await call(route.start, {}, holz)).body;
    expect(data).toMatchObject({
      done: { look: false, people: true, project: true },
      isDismissed: false,
    });
    const gone = await call(
      route.start,
      {},
      { ...holz, method: "PATCH", body: { dismissed: true } }
    );
    expect(gone.body.data.isDismissed).toBe(true);
    // Only here.
    as("dora");
    expect((await call(route.start, {}, tab)).body.data.isDismissed).toBe(
      false
    );
    // SYNERGIE has no such list.
    as("olga");
    expect((await call(route.start)).status).toBe(404);
  });
});
