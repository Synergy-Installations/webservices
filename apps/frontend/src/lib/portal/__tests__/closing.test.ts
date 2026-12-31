import { Types } from "mongoose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  asMember,
  call,
  clerkCalls,
  DACH,
  get,
  HOLZ,
  id,
  joinCompany,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  PROJECTS,
  put,
  resetWorld,
  setState,
  switchOn,
  ZAUN,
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
  "@com.synergy/frontend-backend-dashboard/mail/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 60_000 });

const load = async () => ({
  closing:
    await import("../../../app/[locale]/api/dashboard/settings/data/closing/route"),
  deletion:
    await import("../../../app/[locale]/api/dashboard/operator/companies/[id]/deletion/route"),
  company:
    await import("../../../app/[locale]/api/dashboard/operator/companies/[id]/route"),
  me: await import("../../../app/[locale]/api/dashboard/me/route"),
  account:
    await import("../../../app/[locale]/api/dashboard/personal/account/route"),
  files:
    await import("@com.synergy/frontend-backend-dashboard/companies/companyFiles"),
  companies:
    await import("@com.synergy/frontend-backend-dashboard/platform/companies"),
  context:
    await import("@com.synergy/frontend-backend-dashboard/platform/companyContext"),
  auditLog: (
    await import("@com.synergy/frontend-backend-dashboard/models/auditLog")
  ).default,
});
let route: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, {
    companies: {},
    companyClosing: { days: 30 },
    accountDeletion: {},
    dataExport: {},
    guestCompanies: {},
    subscriptions: {},
  });
  as("hanna");
});

const DAY = 24 * 60 * 60 * 1000;
/** As if the company had asked so long ago. */
const askedDaysAgo = (company: string, days: number, person = PEOPLE.hanna) => {
  get("Company", company)!.closing = {
    askedAt: new Date(Date.now() - days * DAY),
    askedBy: new Types.ObjectId(person),
    reason: "",
    deleteFrom: new Date(Date.now() + (30 - days) * DAY),
  };
  route.companies.clearCompanyCache();
};
const ofCompany = (model: string, company: string) =>
  all(model).filter(({ tenantId }) => tenantId === company);

describe("asking to close a company", () => {
  it("changes nothing for 30 days, and can be taken back by any admin", async () => {
    const asked = await call(
      route.closing,
      {},
      { body: { reason: "Wir hören auf" } }
    );
    expect(asked.status).toBe(201);
    expect(asked.body.data.closing).toMatchObject({
      askedBy: "Hanna Muster",
      reason: "Wir hören auf",
    });
    const company = get("Company", HOLZ)!;
    expect(company.state).toBe("active");
    const days =
      (new Date(company.closing.deleteFrom).getTime() - Date.now()) / DAY;
    expect(Math.round(days)).toBe(30);
    // Every admin, and the operator.
    expect(mails.map(({ to }) => to)).toEqual([
      "hanna@example.com",
      "office@synergie.cc",
    ]);
    expect(mails[0].text).toContain("Hanna Muster hat beantragt");
    expect(ofCompany("AuditLog", HOLZ)).toHaveLength(1);
    expect((await call(route.me)).body.data.deleteFrom).toBe(
      asked.body.data.closing.deleteFrom
    );

    // Twice is not twice as soon.
    await call(route.closing, {}, { body: {} });
    expect(mails).toHaveLength(2);

    joinCompany(HOLZ, "karl", ["all:*"]);
    as("karl");
    const back = await call(route.closing, {}, { method: "DELETE" });
    expect(back.body.data.closing).toBeNull();
    expect(get("Company", HOLZ)!.closing).toBeUndefined();
    expect(mails.at(-1)!.subject).toContain("bleibt doch bestehen");
  });

  it("also works in a company that can only read or is closed", async () => {
    for (const state of ["readOnly", "closed"]) {
      setState(HOLZ, state);
      expect((await call(route.closing, {}, { body: {} })).status).toBe(201);
      expect((await call(route.closing, {}, { method: "DELETE" })).status).toBe(
        200
      );
    }
  });

  it("is for admins of the company, never for SYNERGIE itself", async () => {
    as("hugo");
    expect((await call(route.closing, {}, { body: {} })).status).toBe(403);
    as("olga");
    expect((await call(route.closing, {}, { body: {} })).status).toBe(404);
    expect(get("Company", HOLZ)!.closing).toBeUndefined();
    as("hanna");
    await switchOn(OPERATOR, { companies: {} });
    expect((await call(route.closing, {}, { body: {} })).status).toBe(404);
  });

  it("waits for the subscription to be cancelled", async () => {
    const plan = put("Subscription", {
      tenantId: HOLZ,
      state: "active",
      cancelAtPeriodEnd: false,
    });
    const refused = await call(route.closing, {}, { body: {} });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain("Abo");
    get("Subscription", plan)!.cancelAtPeriodEnd = true;
    expect((await call(route.closing, {}, { body: {} })).status).toBe(201);
  });
});

describe("deleting a company", () => {
  const kept = "user-upload/firma/" + HOLZ + "/dashboard/x/rechnung.pdf";
  beforeEach(() => {
    put("Invoice", {
      tenantId: HOLZ,
      release: { state: "approved" },
      pdf: { filePath: `/${kept}` },
    });
    put("Invoice", { tenantId: HOLZ, release: { state: "draft" } });
    put("Message", {
      tenantId: HOLZ,
      submitId: PROJECTS.holz,
      message: "Hallo",
    });
    put("Message", {
      tenantId: DACH,
      submitId: PROJECTS.dach,
      message: "Bleibt",
    });
    put("AuditLog", { tenantId: HOLZ, entityType: "submit", entityId: id(12) });
    put("AuditLog", { tenantId: DACH, entityType: "submit", entityId: id(14) });
  });
  const ask = (name: string, company = HOLZ) =>
    call(route.deletion, { id: company }, { body: { name } });

  it("shows first what goes and what stays", async () => {
    askedDaysAgo(HOLZ, 10);
    as("olga");
    const { body } = await call(route.deletion, { id: HOLZ });
    expect(body.data.whyNot).toMatch(/überlegen/);
    expect(body.data.list).toContainEqual({
      name: "Projekte",
      goes: 2,
      stays: 0,
      why: "",
    });
    expect(body.data.list).toContainEqual({
      name: "Rechnungen",
      goes: 1,
      stays: 1,
      why: expect.stringContaining("7 Jahre"),
    });
    expect(all("Message")).toHaveLength(2);
  });

  it("does nothing before the time is over, without a wish or the name", async () => {
    as("olga");
    expect((await ask("Holz Muster")).status).toBe(409);
    askedDaysAgo(HOLZ, 29);
    expect((await ask("Holz Muster")).status).toBe(409);
    askedDaysAgo(HOLZ, 31);
    const wrong = await ask("Holz");
    expect(wrong.status).toBe(400);
    expect(wrong.body.fields.name).toContain("nicht der Name");
    expect(ofCompany("Submit", HOLZ)).toHaveLength(2);
    expect(get("Company", HOLZ)!.state).toBe("active");
    // Nobody but the operator, and never SYNERGIE itself.
    as("hanna");
    expect((await ask("Holz Muster")).status).toBe(403);
    as("olga");
    expect((await ask("SYNERGIE Montagen", OPERATOR)).status).toBe(404);
  });

  it("deletes everything of this company and nothing of the others", async () => {
    askedDaysAgo(HOLZ, 31);
    get("Company", HOLZ)!.clerkOrganizationId = "org_1";
    const others = ["Submit", "CompanyMember", "Message", "AuditLog"] as const;
    const before = others.map((model) => ofCompany(model, DACH).length);
    as("olga");
    const { status, body } = await ask("holz muster");
    expect(status).toBe(200);
    expect(body.data.isDone).toBe(true);

    for (const model of ["Submit", "Step", "Message", "CompanyMember"]) {
      expect(ofCompany(model, HOLZ), model).toEqual([]);
    }
    expect(ofCompany("AuditLog", HOLZ)).toEqual([]);
    expect(ofCompany("Invoice", HOLZ)).toHaveLength(1);
    expect(others.map((model) => ofCompany(model, DACH).length)).toEqual(
      before
    );
    // Its people keep their accounts.
    expect(get("User", PEOPLE.hanna)).toBeTruthy();
    expect(clerkCalls.map(({ what }) => what)).toEqual(["deleteOrganization"]);

    const company = get("Company", HOLZ)!;
    expect(company).toMatchObject({
      name: "Holz Muster",
      slug: "holz",
      state: "closed",
      domains: [],
    });
    expect(company.deletion.keptUntil).toMatch(/^\d{4}-12-31$/);
    expect(mails.map(({ to }) => to)).toEqual(["hanna@example.com"]);
    expect(
      ofCompany("AuditLog", OPERATOR).map(({ changes }) => changes[0].after)
    ).toEqual(["Löschen begonnen", "Gelöscht"]);

    // It does not open again, and a second time there is nothing to do.
    expect(
      (
        await call(
          route.company,
          { id: HOLZ },
          { method: "PATCH", body: { state: "active", reason: "Doch" } }
        )
      ).status
    ).toBe(404);
    expect((await ask("Holz Muster")).status).toBe(409);
    as("hanna");
    expect((await call(route.me)).body.data.companies).toEqual([]);

    // The invoices go when their years are over.
    company.deletion.keptUntil = "2020-12-31";
    as("olga");
    expect((await ask("Holz Muster")).body.data.isDone).toBe(true);
    expect(ofCompany("Invoice", HOLZ)).toEqual([]);
  });

  it("ends its jobs for others", async () => {
    askedDaysAgo(DACH, 31, PEOPLE.dora);
    const job = put("GuestAssignment", {
      tenantId: HOLZ,
      submitId: new Types.ObjectId(PROJECTS.holz),
      kind: "job",
      guestCompanyId: DACH,
      state: "accepted",
      acceptedAt: new Date(),
      people: [{ userId: new Types.ObjectId(PEOPLE.dirk), stepIds: [] }],
      notes: [],
      days: [],
      from: "2026-01-01",
      to: "2026-12-31",
    });
    get("Submit", PROJECTS.holz)!.members.push(asMember("dirk", ["read"]));
    as("olga");
    expect((await ask("Dach Muster", DACH)).body.data.isDone).toBe(true);
    expect(get("GuestAssignment", job)!.state).toBe("ended");
    expect(get("Submit", PROJECTS.holz)!.members).toHaveLength(1);
  });

  it("clears its folders in the storage, but keeps what invoices need", async () => {
    const folder = `user-upload/firma/${HOLZ}/`;
    const files = new Set([
      `${folder}dashboard/x/foto.jpg`,
      kept,
      `funnel-uploads/firma/${HOLZ}/s1/plan.pdf`,
      `user-upload/firma/${DACH}/dashboard/y/foto.jpg`,
      "user-upload/dashboard/z/foto.jpg",
    ]);
    const storage = {
      list: async (path: string) => {
        const names = new Map<string, boolean>();
        for (const file of Array.from(files)) {
          if (!file.startsWith(path)) continue;
          const [name, ...rest] = file.slice(path.length).split("/");
          names.set(name, rest.length > 0);
        }
        return Array.from(names, ([ObjectName, IsDirectory]) => ({
          ObjectName,
          IsDirectory,
        }));
      },
      remove: async (path: string) => void files.delete(path),
    };
    // Nothing before the company is deleted.
    askedDaysAgo(HOLZ, 31);
    expect(await route.files.clearDeletedCompanies(storage, 10_000)).toEqual(
      []
    );
    as("olga");
    await ask("Holz Muster");
    const [cleared] = await route.files.clearDeletedCompanies(storage, 10_000);
    expect(cleared).toMatchObject({ removed: 2, kept: 1, isDone: true });
    expect(Array.from(files).sort()).toEqual(
      [
        kept,
        `user-upload/firma/${DACH}/dashboard/y/foto.jpg`,
        "user-upload/dashboard/z/foto.jpg",
      ].sort()
    );
    expect(await route.files.clearDeletedCompanies(storage, 10_000)).toEqual(
      []
    );
  });

  it("is the only way to empty a protocol", async () => {
    await expect(
      route.context.runAsCompany(HOLZ, () => route.auditLog.deleteMany({}))
    ).rejects.toThrow(/append-only/);
  });
});

describe("deleting the own account", () => {
  const page = () => call(route.account);
  const remove = (isRead = true) =>
    call(route.account, {}, { method: "DELETE", body: { isRead } });

  it("says before what happens, and wants a clear yes", async () => {
    as("dirk");
    get("Submit", PROJECTS.holz)!.members.push(asMember("dirk", ["read"]));
    expect((await page()).body.data).toEqual({
      emailAddress: "dirk@example.com",
      companies: [
        { id: DACH, name: "Dach Muster", isLastAdmin: false, isClosing: false },
      ],
      projects: 1,
    });
    expect((await remove(false)).status).toBe(400);
    expect(clerkCalls).toEqual([]);
  });

  it("keeps the last admin until somebody follows or the company closes", async () => {
    const refused = await remove();
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain("„Holz Muster“");
    expect(clerkCalls).toEqual([]);
    askedDaysAgo(HOLZ, 1);
    expect((await remove()).status).toBe(200);
    expect(get("User", PEOPLE.hanna)).toBeUndefined();
  });

  it("takes the person out of everything and keeps what they wrote", async () => {
    joinCompany(ZAUN, "dirk", ["all:submits"]);
    get("Submit", PROJECTS.holz)!.members.push(asMember("dirk", ["read"]));
    const message = put("Message", {
      tenantId: DACH,
      submitId: new Types.ObjectId(PROJECTS.dach),
      message: "Fertig",
      sentByUserId: new Types.ObjectId(PEOPLE.dirk),
    });
    for (const model of ["Notice", "PersonalSetup"]) {
      put(model, { tenantId: DACH, userId: new Types.ObjectId(PEOPLE.dirk) });
      put(model, { tenantId: DACH, userId: new Types.ObjectId(PEOPLE.dana) });
    }
    put("Invitation", {
      tenantId: HOLZ,
      userUid: new Types.ObjectId(PEOPLE.dirk),
      emailAddress: "dirk@example.com",
      status: "accepted",
    });
    // Whatever became of the company.
    setState(DACH, "closed");
    as("dirk");
    expect((await remove()).status).toBe(200);
    expect(clerkCalls).toEqual([{ what: "deleteUser", with: "clerk_dirk" }]);
    expect(get("User", PEOPLE.dirk)).toBeUndefined();
    const isDirk = (doc: Record<string, any>) =>
      [doc.userId, doc.userUid].map(String).includes(PEOPLE.dirk);
    for (const model of [
      "CompanyMember",
      "Notice",
      "PersonalSetup",
      "Invitation",
    ]) {
      expect(all(model).filter(isDirk), model).toEqual([]);
    }
    expect(all("Notice")).toHaveLength(1);
    expect(get("Submit", PROJECTS.holz)!.members).toHaveLength(1);
    expect(get("Message", message)).toMatchObject({ message: "Fertig" });
    expect(mails.map(({ to }) => to)).toEqual(["dirk@example.com"]);
    // Both companies can see that it happened.
    for (const company of [DACH, ZAUN]) {
      expect(
        ofCompany("AuditLog", company).flatMap(({ changes }) =>
          changes.map(({ after }: { after: unknown }) => after)
        )
      ).toContain("Gelöscht");
    }
  });

  it("is off until the operator switches it on", async () => {
    await switchOn(OPERATOR, { companies: {} });
    as("dirk");
    expect((await page()).status).toBe(404);
    expect((await remove()).status).toBe(404);
    expect(get("User", PEOPLE.dirk)).toBeTruthy();
  });
});
