/**
 * Guest companies on the real routes: exactly the project of the job, exactly
 * its rights, and nothing any more once it is over.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runDaily } from "@com.synergy/frontend-backend-dashboard/billing/billingRuns";
import * as me from "../../../app/[locale]/api/dashboard/me/route";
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
  inCompany,
  joinCompany,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  type Person,
  PROJECTS,
  put,
  resetWorld,
  setState,
  signUp,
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
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 60_000 });

const API = join(__dirname, "../../../app/[locale]/api/dashboard");
type Route = Record<string, unknown>;
const routes = new Map<string, Route>();
const at = (path: string) => routes.get(path)!;

beforeAll(async () => {
  await openWorld();
  const found = readdirSync(API, { recursive: true })
    .map(String)
    .filter(
      (file) =>
        file.endsWith("route.ts") &&
        /^(submits|jobs|guest-companies|crew|settings\/people)\//.test(file)
    );
  for (const file of found) {
    routes.set(
      file.replace(/\/route\.ts$/, ""),
      await import(/* @vite-ignore */ join(API, file))
    );
  }
}, 180_000);

const STEP = id(51);
const OTHER_STEP = id(52);
const CHAT = id(53);
const VAULT = id(54);
const FUTURE = { from: "2027-03-01", to: "2027-03-05" };
const NEEDS_NOTHING = {
  needsLicence: false,
  needsInsurance: false,
  needsCourse: false,
};

beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, {
    companies: {},
    companySignUp: {},
    guestCompanies: NEEDS_NOTHING,
  });
  await switchOn(HOLZ, {
    companies: {},
    guestCompanies: NEEDS_NOTHING,
    offers: {},
    invoices: {},
    materialList: {},
    workDocuments: {},
    extraServices: {},
  });
  const content = (model: string, _id: string, submitId: string) =>
    put(model, {
      _id,
      tenantId: HOLZ,
      submitId: get("Submit", submitId)!._id,
      title: model,
      order: 1,
      visibility: "private",
      members: [asMember("hanna", ["read", "write", "assignRights"])],
      createdAt: new Date(),
    });
  content("Step", STEP, PROJECTS.holz);
  content("Step", OTHER_STEP, PROJECTS.holzOther);
  content("Chat", CHAT, PROJECTS.holz);
  content("Vault", VAULT, PROJECTS.holz);
});

const JOB = {
  emailAddress: "dora@example.com",
  scope: "Montage am Dach",
  ...FUTURE,
  level: "work",
  stepIds: [STEP],
  vaultIds: [VAULT],
  requirements: [],
  amountCents: 100_000,
};

const offer = async (over: object = {}, by: Person = "hanna") => {
  as(by);
  return call(
    at("submits/[id]/guests"),
    { id: PROJECTS.holz },
    { body: { ...JOB, ...over } }
  );
};
const theJob = () => all("GuestAssignment").at(-1)!;
const answer = (body: object, by: Person = "dora", jobId = "", more = {}) => {
  as(by);
  return call(
    at("jobs/[jobId]"),
    { jobId: jobId || String(theJob()._id) },
    { method: "PATCH", body, ...more }
  );
};
const send = (people: Person[], by: Person = "dora", more = {}) => {
  as(by);
  return call(
    at("jobs/[jobId]/people"),
    { jobId: String(theJob()._id) },
    {
      method: "PUT",
      body: { userIds: people.map((person) => PEOPLE[person]) },
      ...more,
    }
  );
};
const end = (by: Person = "hanna") => {
  as(by);
  return call(
    at("submits/[id]/guests/[guestId]"),
    { id: PROJECTS.holz, guestId: String(theJob()._id) },
    { method: "PATCH", body: { action: "end" } }
  );
};
/** The job runs, and Dirk works in the project. */
const running = async (over: object = {}) => {
  expect((await offer(over)).status).toBe(201);
  expect((await answer({ action: "accept" })).status).toBe(200);
  expect((await send(["dirk"])).body.data.refused).toEqual([]);
};
const opens = async (
  person: Person,
  project: string,
  company?: string
): Promise<number> => {
  as(person);
  return (await call(at("submits/[id]"), { id: project }, { company })).status;
};
const isIn = (model: string, key: string, person: Person) =>
  get(model, key)!.members.some(
    (member: any) => String(member.userUid) === PEOPLE[person]
  );

/** Every address below a project that can be read. */
const readAll = async (person: Person, project: string) => {
  as(person);
  const answers: { path: string; status: number; body: any }[] = [];
  for (const [path, route] of Array.from(routes)) {
    if (!path.startsWith("submits/[id]") || !route.GET) continue;
    // Says only whether one asked to be let in; that is for strangers.
    if (path === "submits/[id]/access-request") continue;
    const params: Record<string, string> = {
      stepId: STEP,
      chatId: CHAT,
      vaultId: VAULT,
      guestId: String(all("GuestAssignment")[0]?._id ?? id(99)),
    };
    for (const [, name] of Array.from(path.matchAll(/\[(\w+)\]/g))) {
      params[name] ??= id(98);
    }
    params.id = project;
    answers.push({ path, ...(await call(route, params)) });
  }
  return answers;
};

describe("offering a job", () => {
  it("is for whoever may let people into the project", async () => {
    expect((await offer({}, "hugo")).status).toBe(403);
    expect((await offer({}, "zita")).status).toBe(403);
    expect((await offer({}, "dora")).status).toBe(403);
    expect((await offer()).status).toBe(201);
    expect(mails.map(({ to }) => to)).toEqual(["dora@example.com"]);
    expect(mails[0].text).toContain("Montage am Dach");
    // Not the title: it may be the name of the customer.
    expect(mails[0].text).not.toContain("Projekt holz");
    expect(theJob()).toMatchObject({ tenantId: HOLZ, state: "offered" });
  });

  it("needs the function", async () => {
    await switchOn(HOLZ, { companies: {} });
    expect((await offer()).status).toBe(404);
  });

  it("does not say whose address it is", async () => {
    const known = await offer();
    const unknown = await offer({ emailAddress: "niemand@example.com" });
    const names = (body: any, address: string) =>
      body.data.jobs.find((job: any) => job.emailAddress === address).company;
    expect(names(known.body, "dora@example.com")).toBeNull();
    expect(names(unknown.body, "niemand@example.com")).toBeNull();
    // Nor does a company it never worked with exist for it.
    const guess = await offer({ emailAddress: "", guestCompanyId: ZAUN });
    expect(guess.body.code).toBe("UNKNOWN_COMPANY");
  });

  it("holds steps and folders of other projects back", async () => {
    await offer({ stepIds: [STEP, OTHER_STEP] });
    expect(theJob().stepIds.map(String)).toEqual([STEP]);
  });

  it("goes to a company only once at a time", async () => {
    await running();
    const again = await offer({ emailAddress: "", guestCompanyId: DACH });
    expect(again.body.code).toBe("ALREADY_THERE");
  });

  it("goes to a known company without its address", async () => {
    await running();
    await end();
    const again = await offer({ emailAddress: "", guestCompanyId: DACH });
    expect(again.status).toBe(201);
    expect(theJob()).toMatchObject({
      state: "offered",
      guestCompanyId: DACH,
      emailAddress: "",
    });
    expect((await answer({ action: "accept" })).status).toBe(200);
  });
});

describe("answering", () => {
  it("shows an offer only to the admin with this address", async () => {
    await offer();
    const jobs = async (person: Person) => {
      as(person);
      const { body } = await call(at("jobs"));
      return body.data.jobs.length;
    };
    expect(await jobs("dora")).toBe(1);
    for (const other of ["dirk", "zita", "hugo", "kira"] as const) {
      expect(await jobs(other)).toBe(0);
    }
    // Not at home either: that is a project of its own.
    expect(await jobs("hanna")).toBe(0);
  });

  it("says nothing about the project before the job runs", async () => {
    await offer();
    as("dora");
    const { body } = await call(at("jobs"));
    expect(body.data.jobs[0]).toMatchObject({
      owner: { name: "Holz Muster" },
      scope: "Montage am Dach",
      project: null,
    });
    expect(JSON.stringify(body)).not.toContain("Projekt holz");
    expect(JSON.stringify(body)).not.toContain(PROJECTS.holz);
    expect(await opens("dora", PROJECTS.holz)).toBe(403);
  });

  it("is refused for foreign companies, people and wrong ids", async () => {
    await offer();
    expect((await answer({ action: "accept" }, "zita")).status).toBe(404);
    expect((await answer({ action: "accept" }, "dirk")).status).toBe(403);
    expect((await answer({ action: "accept" }, "dora", id(77))).status).toBe(
      404
    );
    expect((await answer({ action: "accept" }, "dora", "x")).status).toBe(404);
    // Whatever company the tab names: it is none of theirs.
    for (const company of [HOLZ, DACH, OPERATOR]) {
      const { status } = await answer({ action: "accept" }, "zita", "", {
        company,
      });
      expect([403, 404]).toContain(status);
    }
    expect(theJob().state).toBe("offered");
  });

  it("asks back, gets an answer and accepts", async () => {
    await offer();
    mails.length = 0;
    const asked = await answer({ action: "ask", text: "Gibt es ein Gerüst?" });
    expect(asked.status).toBe(200);
    as("hanna");
    await call(
      at("submits/[id]/guests/[guestId]"),
      { id: PROJECTS.holz, guestId: String(theJob()._id) },
      { method: "PATCH", body: { action: "answer", text: "Ja, ab Montag." } }
    );
    expect(theJob().notes.map((note: any) => note.side)).toEqual([
      "guest",
      "owner",
    ]);
    expect((await answer({ action: "accept" })).status).toBe(200);
    expect(theJob()).toMatchObject({ state: "accepted", guestCompanyId: DACH });
    // Only now the name of the company is known.
    as("hanna");
    const { body } = await call(at("submits/[id]/guests"), {
      id: PROJECTS.holz,
    });
    expect(body.data[0].company).toEqual({ id: DACH, name: "Dach Muster" });
  });

  it("declines once and for all", async () => {
    await offer();
    expect((await answer({ action: "decline" })).status).toBe(200);
    expect((await answer({ action: "accept" })).status).toBe(409);
    expect((await send(["dirk"])).status).toBe(409);
  });

  it("needs what the job asks for", async () => {
    await offer({ requirements: ["insurance"] });
    const refused = await answer({ action: "accept" });
    expect(refused.body.code).toBe("QUALIFICATION_MISSING");
    expect(refused.body.error).toContain("Versicherung");
    as("dora");
    const add = (validUntil: string) =>
      call(
        at("crew/qualifications"),
        {},
        {
          body: { kind: "insurance", name: "Haftpflicht", validUntil },
        }
      );
    await add("2020-01-01");
    expect((await answer({ action: "accept" })).status).toBe(409);
    as("dora");
    await add("2099-01-01");
    expect((await answer({ action: "accept" })).status).toBe(200);
  });

  it("works without a subscription and without the function at home", async () => {
    await offer();
    setState(DACH, "readOnly");
    expect((await answer({ action: "accept" })).status).toBe(200);
    expect((await send(["dirk"])).status).toBe(200);
  });

  it("goes on for free when the time without a plan is over", async () => {
    await switchOn(OPERATOR, {
      companies: {},
      companySignUp: { withoutPlanDays: 14 },
      guestCompanies: NEEDS_NOTHING,
      subscriptions: {},
    });
    get("Company", DACH)!.signedUp = true;
    put("Plan", {
      _id: id(80),
      name: "Klein",
      description: "",
      points: [],
      monthCents: 10_000,
      yearCents: null,
      personMonthCents: null,
      personYearCents: null,
      trialDays: 0,
      limits: { users: 5, projects: 1 },
      features: [],
      kinds: ["subcontractor", "business"],
      visible: true,
      order: 1,
      prices: [],
    });
    await offer();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    try {
      await runDaily();
      vi.setSystemTime(start + 15 * 24 * 60 * 60 * 1000);
      await runDaily();
      expect(get("Company", DACH)!.state).toBe("readOnly");
      as("dora");
      const { body } = await call(me, {}, { company: DACH });
      expect(body.data).toMatchObject({
        company: { state: "readOnly" },
        needsPlan: true,
      });
      expect((await answer({ action: "accept" })).status).toBe(200);
      expect((await send(["dirk"])).status).toBe(200);
      expect(await opens("dirk", PROJECTS.holz)).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits until the operator let the company in", async () => {
    get("Company", DACH)!.awaitsRelease = true;
    setState(DACH, "readOnly");
    await offer();
    expect((await answer({ action: "accept" })).body.code).toBe(
      "AWAITS_RELEASE"
    );
  });

  it("does not show jobs under an own domain", async () => {
    await switchOn(DACH, { companyAddresses: {} });
    await offer();
    as("dora");
    const { body } = await call(
      at("jobs"),
      {},
      {
        host: "portal.dach.example",
      }
    );
    expect(body.data?.jobs ?? []).toEqual([]);
  });

  it("shows the offer to somebody who has no company yet", async () => {
    await offer({ emailAddress: "neu@example.com" });
    signUp("clerk_neu", "neu@example.com");
    const { body } = await call(at("jobs"));
    expect(body.data.needsCompany).toBe(true);
    expect(body.data.jobs).toHaveLength(1);
  });
});

describe("people of the guest company", () => {
  it("get into exactly this project, with the rights of the job", async () => {
    await running();
    expect(await opens("dirk", PROJECTS.holz)).toBe(200);
    for (const project of [
      PROJECTS.holzOther,
      PROJECTS.operator,
      PROJECTS.dach,
    ]) {
      for (const company of [undefined, HOLZ, DACH, OPERATOR]) {
        expect(await opens("dirk", project, company)).toBe(403);
      }
    }
    // Nobody else of the company, not even its admin.
    expect(await opens("dana", PROJECTS.holz)).toBe(403);
    expect(await opens("dora", PROJECTS.holz)).toBe(403);
    const member = get("Submit", PROJECTS.holz)!.members.find(
      (entry: any) => String(entry.userUid) === PEOPLE.dirk
    );
    expect(member.rights).toEqual(["read", "write"]);
    expect(isIn("Step", STEP, "dirk")).toBe(true);
    expect(isIn("Vault", VAULT, "dirk")).toBe(true);
    expect(isIn("Chat", CHAT, "dirk")).toBe(false);
  });

  it("only look on with „Nur ansehen“", async () => {
    await running({ level: "read" });
    const member = get("Submit", PROJECTS.holz)!.members.find(
      (entry: any) => String(entry.userUid) === PEOPLE.dirk
    );
    expect(member.rights).toEqual(["read"]);
  });

  it("never see prices or the offers of the company", async () => {
    put("Offer", {
      tenantId: HOLZ,
      submitId: get("Submit", PROJECTS.holz)!._id,
      number: "GEHEIM-1",
      status: "sent",
      createdAt: new Date(),
    });
    await running();
    const seen = await readAll("dirk", PROJECTS.holz);
    const text = JSON.stringify(seen);
    expect(text).not.toContain("GEHEIM-1");
    expect(text).not.toContain("100000");
    const status = (path: string) =>
      seen.find((entry) => entry.path === path)?.status;
    expect(status("submits/[id]/offers")).toBe(403);
    expect([403, 404]).toContain(status("submits/[id]/invoices"));
    // Who else works there, and for how much, is not theirs either.
    expect(status("submits/[id]/guests")).toBe(403);
  });

  it("see material and papers like a Monteur, only while it runs", async () => {
    await running();
    as("dirk");
    const params = { id: PROJECTS.holz };
    const me = await call(at("submits/[id]/me"), params);
    expect(me.body.data).toMatchObject({ role: "monteur", isAdmin: false });
    expect((await call(at("submits/[id]/material"), params)).status).toBe(200);
    // Named by hand they are a guest like before.
    get("Submit", PROJECTS.holz)!.members.push(asMember("zita", ["read"]));
    as("zita");
    expect((await call(at("submits/[id]/material"), params)).status).toBe(403);
  });

  it("are chosen from the own company only", async () => {
    await running();
    const foreign = await send(["hugo"]);
    expect(foreign.status).toBe(400);
    expect((await send(["dana"], "zita")).status).toBe(404);
    expect((await send(["dana"], "dirk")).status).toBe(403);
    // Whoever does not work there any more is out.
    expect((await send(["dana"])).status).toBe(200);
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    expect(isIn("Step", STEP, "dirk")).toBe(false);
    expect(await opens("dana", PROJECTS.holz)).toBe(200);
  });

  it("do not include the customer or somebody who is there anyway", async () => {
    get("Submit", PROJECTS.holz)!.members.push(asMember("dana", ["read"]));
    await running();
    const { body } = await send(["dirk", "dana"]);
    expect(body.data.refused).toEqual([PEOPLE.dana]);
    await end();
    // What Dana had on her own she keeps.
    expect(await opens("dana", PROJECTS.holz)).toBe(200);
  });

  it("stay out once the project took them out", async () => {
    await running();
    as("hanna");
    const submit = get("Submit", PROJECTS.holz)!;
    const { status } = await call(
      at("submits/[id]"),
      { id: PROJECTS.holz },
      {
        method: "PUT",
        body: {
          members: submit.members
            .filter((entry: any) => String(entry.userUid) !== PEOPLE.dirk)
            .map((entry: any) => ({
              ...entry,
              userUid: String(entry.userUid),
            })),
        },
      }
    );
    expect(status).toBe(200);
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    expect(theJob().people).toEqual([]);
    expect((await send(["dirk"])).body.data.refused).toEqual([PEOPLE.dirk]);
  });

  it("are out of it when they leave their company", async () => {
    await running();
    as("dora");
    await switchOn(DACH, { companies: {} });
    const { status } = await call(
      at("settings/people/[id]"),
      { id: PEOPLE.dirk },
      { method: "DELETE", path: `settings/people/${PEOPLE.dirk}` }
    );
    expect(status).toBe(200);
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    expect(isIn("Step", STEP, "dirk")).toBe(false);
    expect(theJob().people).toEqual([]);
  });
});

describe("the end of a job", () => {
  it.each(["hanna", "dora"] as const)(
    "closes every address of the project at once (%s)",
    async (who) => {
      await running();
      get("Step", STEP)!.assigneeId = get("User", PEOPLE.dirk)!._id;
      get("Chat", CHAT)!.members.push(asMember("dirk", ["read", "messages"]));
      const open = (await readAll("dirk", PROJECTS.holz)).filter(
        ({ status }) => status === 200
      );
      expect(open.length).toBeGreaterThan(5);

      const ended =
        who === "hanna" ? await end() : await answer({ action: "end" });
      expect(ended.status).toBe(200);
      for (const { path, status } of await readAll("dirk", PROJECTS.holz)) {
        expect({ path, isOpen: ![401, 403, 404].includes(status) }).toEqual({
          path,
          isOpen: false,
        });
      }
      for (const [model, key] of [
        ["Submit", PROJECTS.holz],
        ["Step", STEP],
        ["Chat", CHAT],
        ["Vault", VAULT],
      ] as const) {
        expect(isIn(model, key, "dirk")).toBe(false);
      }
      expect(get("Step", STEP)!.assigneeId).toBeNull();
      // Neither side brings anybody back.
      expect((await send(["dirk"])).status).toBe(409);
      expect((await answer({ action: "accept" })).status).toBe(409);
      expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    }
  );

  it("is not undone by an older list of people", async () => {
    await running();
    const old = get("Submit", PROJECTS.holz)!.members.map((entry: any) => ({
      ...entry,
      userUid: String(entry.userUid),
    }));
    await end();
    as("hanna");
    const { status } = await call(
      at("submits/[id]"),
      { id: PROJECTS.holz },
      { method: "PUT", body: { members: old } }
    );
    expect(status).toBe(409);
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    // A list that was on its way at this moment is put right afterwards.
    get("Submit", PROJECTS.holz)!.members.push(asMember("dirk", ["read"]));
    const { settleGuests } =
      await import("@com.synergy/frontend-backend-dashboard/portal/assignmentStore");
    await inCompany(HOLZ, () =>
      settleGuests(PROJECTS.holz, {
        userId: "clerk_hanna",
        dbUserId: PEOPLE.hanna,
      })
    );
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
  });

  it("wins against people who are sent at the same moment", async () => {
    for (let round = 0; round < 5; round++) {
      await running();
      await Promise.all([send(["dirk", "dana"]), end()]);
      expect(theJob().state).toBe("ended");
      expect(isIn("Submit", PROJECTS.holz, "dirk")).toBe(false);
      expect(isIn("Submit", PROJECTS.holz, "dana")).toBe(false);
    }
  });

  it("works while everything is switched off or read-only", async () => {
    await running();
    await switchOn(HOLZ, {});
    setState(HOLZ, "readOnly");
    expect((await end()).status).toBe(200);
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
  });

  it("is not for others", async () => {
    await running();
    for (const person of ["zita", "hugo", "dirk", "dora"] as const) {
      expect((await end(person)).status).toBe(403);
    }
    expect((await answer({ action: "end" }, "zita")).status).toBe(404);
    expect(theJob().state).toBe("accepted");
    // The job of this project cannot be reached through another one.
    as("hanna");
    const { status } = await call(
      at("submits/[id]/guests/[guestId]"),
      { id: PROJECTS.holzOther, guestId: String(theJob()._id) },
      { method: "PATCH", body: { action: "end" } }
    );
    expect(status).toBe(409);
    expect(theJob().state).toBe("accepted");
  });

  it("leaves whoever was invited by name since", async () => {
    await running();
    await inCompany(HOLZ, async () => {
      const { invitedByName } =
        await import("@com.synergy/frontend-backend-dashboard/portal/assignmentStore");
      await invitedByName(PROJECTS.holz, PEOPLE.dirk);
    });
    await end();
    expect(await opens("dirk", PROJECTS.holz)).toBe(200);
  });
});

describe("a team project of SYNERGIE", () => {
  it("shows people of a guest company what a Monteur sees", async () => {
    await switchOn(OPERATOR, {
      companies: {},
      guestCompanies: NEEDS_NOTHING,
      materialList: {},
    });
    as("olga");
    const made = await call(
      at("submits/[id]/guests"),
      { id: PROJECTS.operator },
      { body: { ...JOB, stepIds: [], vaultIds: [] } }
    );
    expect(made.status).toBe(201);
    await answer({ action: "accept" });
    await send(["dirk"]);
    as("dirk");
    const params = { id: PROJECTS.operator };
    expect((await call(at("submits/[id]/material"), params)).status).toBe(200);
    expect((await call(at("submits/[id]/offers"), params)).status).not.toBe(
      200
    );
    joinCompany(ZAUN, "karl");
    as("karl");
    expect((await call(at("submits/[id]/material"), params)).status).toBe(403);
  });
});

describe("availability", () => {
  const states = async (by: Person, company = DACH) => {
    as(by);
    return call(
      at("guest-companies/[companyId]/availability"),
      { companyId: company },
      { path: `guest-companies/${company}/availability?from=2027-03-01` }
    );
  };
  const save = (isShared: boolean) => {
    as("dora");
    return call(
      at("crew/availability"),
      {},
      {
        method: "PUT",
        body: {
          week: [2, 2, 2, 2, 2, 0, 0],
          exceptions: [{ from: "2027-03-08", to: "2027-03-12", crews: 0 }],
          isShared,
        },
      }
    );
  };

  it("is seen by companies it works with, as one word, if it wants", async () => {
    expect((await states("hanna")).status).toBe(404);
    await running();
    expect((await save(false)).status).toBe(200);
    expect((await states("hanna")).body.data).toBeNull();
    await save(true);
    const { body } = await states("hanna");
    expect(body.data[0]).toEqual({ day: "2027-03-01", state: "partly" });
    expect(body.data[5]).toEqual({ day: "2027-03-06", state: "full" });
    expect(body.data[7]).toEqual({ day: "2027-03-08", state: "full" });
    expect(body.data[14]).toEqual({ day: "2027-03-15", state: "free" });
    // Never a number, a name or a reason.
    expect(
      new Set(body.data.flatMap((entry: object) => Object.keys(entry)))
    ).toEqual(new Set(["day", "state"]));
    for (const stranger of ["zita", "hugo", "dirk"] as const) {
      expect((await states(stranger)).status).not.toBe(200);
    }
  });
});

describe("every morning", () => {
  const runs = () =>
    import("@com.synergy/frontend-backend-dashboard/portal/guestRuns");
  const ORIGIN = "https://synergie.cc";

  it("ends jobs whose time is long over", async () => {
    const { endOverdueJobs } = await runs();
    await running();
    mails.length = 0;
    const at = (day: string) =>
      inCompany(HOLZ, () => endOverdueJobs(ORIGIN, new Date(`${day}T08:00Z`)));
    // Thirty days after the 5th of March.
    expect(await at("2027-04-04")).toBe(0);
    expect(await opens("dirk", PROJECTS.holz)).toBe(200);
    // Other companies only look after their own.
    await inCompany(DACH, () =>
      endOverdueJobs(ORIGIN, new Date("2028-01-01T08:00Z"))
    );
    expect(theJob().state).toBe("accepted");
    expect(await at("2027-04-05")).toBe(1);
    expect(theJob().state).toBe("ended");
    expect(await opens("dirk", PROJECTS.holz)).toBe(403);
    expect(await at("2027-04-06")).toBe(0);
  });

  it("writes once before something runs out", async () => {
    const { remindOfQualifications } = await runs();
    put("Qualification", {
      tenantId: DACH,
      kind: "insurance",
      name: "Haftpflicht",
      validUntil: "2027-03-20",
      remindedFor: null,
    });
    const at = (day: string) =>
      inCompany(DACH, () =>
        remindOfQualifications(ORIGIN, new Date(`${day}T08:00Z`))
      );
    expect(await at("2027-01-01")).toBe(0);
    expect(await at("2027-03-01")).toBe(1);
    expect(mails.map(({ to }) => to)).toEqual(["dora@example.com"]);
    expect(mails[0].subject).toBe("Haftpflicht läuft ab");
    expect(await at("2027-03-02")).toBe(0);
  });
});

describe("proofs", () => {
  it("stay with the company", async () => {
    await running({ requirements: [] });
    as("dora");
    const { body } = await call(
      at("crew/qualifications"),
      {},
      {
        body: { kind: "licence", name: "Befugnis", validUntil: null },
      }
    );
    const params = { qualificationId: body.data.id };
    const route = at("crew/qualifications/[qualificationId]");
    for (const other of ["hanna", "zita", "dirk"] as const) {
      as(other);
      expect((await call(route, params)).status).not.toBe(200);
      expect((await call(route, params, { company: DACH })).status).not.toBe(
        200
      );
    }
    expect(clerkCalls).toEqual([]);
  });
});
