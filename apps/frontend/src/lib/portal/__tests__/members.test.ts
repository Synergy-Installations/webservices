import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  asMember,
  call,
  get,
  HOLZ,
  id,
  inCompany,
  openWorld,
  PEOPLE,
  type Person,
  PROJECTS,
  put,
  resetWorld,
} from "./world";

/**
 * Who takes part in a project: several people change it at the same moment,
 * and what those see who may only do a part.
 */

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
  submits: await import("../../../app/[locale]/api/dashboard/submits/route"),
  submit:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
  invitations:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/invitations/route"),
  invitation:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/invitations/[userUid]/route"),
  request:
    await import("../../../app/[locale]/api/dashboard/access-requests/[requestId]/route"),
  chats:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/chats/route"),
  chat: await import("../../../app/[locale]/api/dashboard/submits/[id]/chats/[chatId]/route"),
  steps:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/steps/route"),
  step: await import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/route"),
  vaults:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/vaults/route"),
  vault:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/vaults/[vaultId]/route"),
  assets:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/vaults/[vaultId]/assets/route"),
  auth: await import("../../../app/[locale]/api/dashboard/_auth"),
});
let route: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(resetWorld);

const HERE = { id: PROJECTS.holz };
const WAITING = id(80);

const project = () => get("Submit", PROJECTS.holz)!;
const people = () =>
  project().members.map((member: any) => String(member.userUid));
const sent = (...members: [string, string[]][]) =>
  members.map(([userUid, rights]) => ({ userUid, rights }));
const HANNA: [string, string[]] = [
  PEOPLE.hanna,
  ["read", "write", "assignRights"],
];
const save = (body: object) =>
  call(route.submit, HERE, { method: "PUT", body });

/** Was invited and has no account yet. */
const invite = () => {
  put("User", {
    _id: WAITING,
    createdUserAuthId: null,
    emailAddress: "wartet@example.com",
    createdAt: new Date(),
  });
  project().members.push({
    ...asMember("hugo", ["read"]),
    userUid: WAITING,
    userAuthId: undefined,
  });
};

describe("several people change who takes part", () => {
  it("nobody undoes what somebody else does at the same moment", async () => {
    as("hanna");
    invite();
    const requestId = put("AccessRequest", {
      tenantId: HOLZ,
      submitId: project()._id,
      userUid: PEOPLE.dana,
      userAuthId: "clerk_dana",
      emailAddress: "dana@example.com",
      status: "pending",
    });
    const answers = await Promise.all([
      call(route.invitations, HERE, {
        body: { emailAddress: "dirk@example.com", rights: ["read"] },
      }),
      call(route.invitations, HERE, {
        body: { emailAddress: "karl@example.com", rights: ["read"] },
      }),
      call(
        route.invitation,
        { ...HERE, userUid: WAITING },
        { method: "DELETE" }
      ),
      call(route.request, { requestId }, { body: { decision: "approve" } }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(people().sort()).toEqual(
      [PEOPLE.hanna, PEOPLE.dirk, PEOPLE.karl, PEOPLE.dana].sort()
    );
    // Each change is in the log on its own, one after the other.
    const entries = all("AuditLog").filter(
      ({ entityType, submitId }) =>
        entityType === "submit" && String(submitId) === PROJECTS.holz
    );
    expect(entries).toHaveLength(4);
  });

  it("a list that is out of date is not saved", async () => {
    as("hanna");
    const seen = sent(HANNA);
    // Somebody else lets Dirk in meanwhile.
    project().members.push(asMember("dirk", ["read"]));
    const { status, body } = await save({
      previousMembers: seen,
      members: [...seen, ...sent([PEOPLE.karl, ["read"]])],
    });
    expect(status).toBe(409);
    expect(body.error).toContain("inzwischen");
    expect(people()).toEqual([PEOPLE.hanna, PEOPLE.dirk]);

    const again = await save({
      previousMembers: sent([PEOPLE.dirk, ["read"]], HANNA),
      members: sent(HANNA, [PEOPLE.dirk, ["read"]], [PEOPLE.karl, ["read"]]),
    });
    expect(again.status).toBe(200);
    expect(people()).toEqual([PEOPLE.hanna, PEOPLE.dirk, PEOPLE.karl]);
    expect(project()).not.toHaveProperty("previousMembers");
  });

  it("the same for a step, conversation or folder", async () => {
    as("hanna");
    const stepId = put("Step", {
      tenantId: HOLZ,
      submitId: project()._id,
      title: "Schritt",
      visibility: "private",
      members: [asMember("hanna", ["read", "edit", "assignRights"])],
    });
    project().members.push(asMember("hugo", ["read"]));
    const change = (previousMembers: object[]) =>
      call(
        route.step,
        { ...HERE, stepId },
        {
          method: "PUT",
          body: {
            previousMembers,
            members: sent(
              [PEOPLE.hanna, ["read", "edit", "assignRights"]],
              [PEOPLE.hugo, ["read"]]
            ),
          },
        }
      );
    expect((await change([])).status).toBe(409);
    expect(get("Step", stepId)!.members).toHaveLength(1);
    const seen = sent([PEOPLE.hanna, ["assignRights", "read", "edit"]]);
    expect((await change(seen)).status).toBe(200);
    expect(get("Step", stepId)!.members).toHaveLength(2);
  });
});

describe("the answer", () => {
  it("of saving shows the project only to those who may read it", async () => {
    joinAsClerk("hugo");
    as("hugo");
    const stepId = put("Step", {
      tenantId: HOLZ,
      submitId: project()._id,
      title: "Schritt",
      visibility: "private",
      members: [],
    });
    const { status, body } = await save({ currentStepId: stepId });
    expect(status).toBe(200);
    expect(body).toEqual({ success: true });
    expect(String(project().currentStepId)).toBe(stepId);

    as("hanna");
    expect((await save({ currentStepId: null })).body.data).toMatchObject({
      title: "Projekt holz",
    });
  });

  it("says „not allowed“ to somebody who is signed in, and 401 only to others", async () => {
    const content = {
      tenantId: HOLZ,
      submitId: project()._id,
      title: "x",
      visibility: "private",
      members: [],
    };
    const stepId = put("Step", content);
    const chatId = put("Chat", content);
    const vaultId = put("Vault", content);
    const asks: [Record<string, unknown>, object][] = [
      [route.chats, {}],
      [route.steps, {}],
      [route.vaults, {}],
      [route.chat, { chatId }],
      [route.step, { stepId }],
      [route.vault, { vaultId }],
      [route.assets, { vaultId }],
    ];
    const answers = () =>
      Promise.all(
        asks.map(async ([which, more]) => {
          const { status } = await call(which, { ...HERE, ...more });
          return status;
        })
      );
    as("karl");
    expect(new Set(await answers())).toEqual(new Set([403]));
    as(null);
    expect(new Set(await answers())).toEqual(new Set([401]));
  });
});

/** May move projects to another step, but reads none of them. */
const joinAsClerk = (person: Person) => {
  const member = all("CompanyMember").find(
    ({ userId, tenantId }) =>
      String(userId) === PEOPLE[person] && tenantId === HOLZ
  )!;
  member.accessRights = ["all:status"];
};

describe("the customer", () => {
  it("finds the project, however the address was typed in", async () => {
    project().emailAddress = "Kira@Example.com";
    as("kira");
    const { body } = await call(route.submits);
    expect(body.data.map(({ title }: any) => title)).toEqual(["Projekt holz"]);
    expect((await call(route.submit, HERE)).status).toBe(200);
  });
});

describe("somebody who was invited", () => {
  it("is let in, whichever message of the sign-in came first", async () => {
    invite();
    // Another account took the address first: made without the link.
    const { signUp } = await import("./world");
    signUp("clerk_late", "wartet@example.com");
    put("User", {
      _id: id(81),
      createdUserAuthId: "clerk_late",
      emailAddress: "wartet@example.com",
      accessRights: [],
      createdAt: new Date(),
    });
    await inCompany(HOLZ, () =>
      route.auth.getAccessContextForUserId("clerk_late")
    );
    expect(
      project().members.find(
        (member: any) => String(member.userUid) === WAITING
      )
    ).toMatchObject({ userAuthId: "clerk_late" });
    expect((await call(route.submit, HERE, { company: HOLZ })).status).toBe(
      200
    );
  });
});
