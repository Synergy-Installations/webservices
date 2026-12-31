import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose, { Types } from "mongoose";
import {
  MemoryDb,
  useMemoryDb,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";

/**
 * What a company sets up for itself, through the real routes: who may change
 * it, that it needs its switch, and that it stays in the company.
 */

// Never connects: `mongoose.connect` is replaced below.
vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
const { state, mails } = vi.hoisted(() => ({
  state: { userId: null as string | null },
  mails: [] as { to: string; subject: string; text: string }[],
}));
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  () => ({
    sendDashboardMail: async (to: string, mail: object) => {
      mails.push({ to, ...mail } as (typeof mails)[number]);
    },
    sendDashboardMailEach: async () => ({ sent: [], failed: [] }),
  })
);

vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => ({ userId: state.userId }),
  clerkClient: async () => ({
    users: {
      getUser: async (id: string) => ({
        id,
        emailAddresses: [
          {
            id: "main",
            emailAddress: `${id.replace("clerk_", "")}@example.com`,
            verification: { status: "verified" },
          },
        ],
        phoneNumbers: [],
        privateMetadata: {},
        publicMetadata: {},
      }),
    },
  }),
}));

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const id = (n: number) => String(n).padStart(24, "0");
const PEOPLE = {
  olga: { _id: id(1), rights: ["all:*"] },
  otto: { _id: id(2), rights: ["all:submits"] },
  mario: { _id: id(3), rights: [], montageTeamId: id(40) },
  karl: { _id: id(4), rights: [] },
  fremd: { _id: id(5), rights: [] },
  hanna: { _id: id(6), rights: [] },
} as const;
type Person = keyof typeof PEOPLE;
const PROJECT = id(11);
const STEP = id(21);
const API = "../../../app/[locale]/api/dashboard";

vi.setConfig({ testTimeout: 30_000 });

let db: MemoryDb;
let context: typeof import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
let features: typeof import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
let setupStore: typeof import("@com.synergy/frontend-backend-dashboard/builder/setupStore");
let companies: typeof import("@com.synergy/frontend-backend-dashboard/platform/companies");

const put = (model: string, doc: Record<string, any>) => {
  const _id =
    model !== "Company" &&
    typeof doc._id === "string" &&
    Types.ObjectId.isValid(doc._id)
      ? new Types.ObjectId(doc._id)
      : (doc._id ?? new Types.ObjectId());
  db.of(model).set(String(_id), { ...doc, _id });
};
const as = (person: Person | null, company?: string) => ({ person, company });
type Route = Record<string, (...args: any[]) => Promise<Response>>;

/** Calls a real route as somebody; `GET` unless there is a body. */
async function call(
  { person, company }: ReturnType<typeof as>,
  route: Route,
  params: Record<string, string>,
  {
    body,
    method,
    query = "",
  }: { body?: unknown; method?: string; query?: string } = {}
) {
  state.userId = person && `clerk_${person}`;
  const verb = method ?? (body === undefined ? "GET" : "PUT");
  const response = await route[verb](
    new NextRequest(`https://synergie.cc/at-AT/api/dashboard/x${query}`, {
      method: verb,
      headers: {
        host: "synergie.cc",
        ...(company ? { "x-company": company } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    { params }
  );
  return { status: response.status, body: await response.json() };
}

const setSwitches = (...on: string[]) =>
  db.of("FeatureSettings").set("features", {
    _id: "features",
    features: Object.fromEntries(
      ["companies", ...on].map((key) => [key, { on: true, config: {} }])
    ),
  });
const forgetCaches = async () => {
  companies.clearCompanyCache();
  for (const company of ["synergie", HOLZ]) {
    await context.runAsCompany(company, async () => {
      features.clearFeatureCache();
      setupStore.clearSetupCache();
    });
  }
};

beforeAll(async () => {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const names = [
    "user",
    "submit",
    "step",
    "auditLog",
    "automationRun",
    "company",
    "companyMember",
    "companySetup",
    "customValues",
    "montageTeamApplication",
    "personalSetup",
    "projectClosing",
    "settings",
    "settingsVersion",
    "stepTemplate",
    "stepTemplateSettings",
    "companySettings",
    "team",
    // Shares its collection with the other settings: the last one counts.
    "featureSettings",
  ];
  const models = await Promise.all(
    names.map(
      async (name) =>
        (
          await import(
            `../../../../../../packages/frontend/backend/dashboard/src/db/models/${name}.ts`
          )
        ).default
    )
  );
  context =
    await import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
  features =
    await import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
  setupStore =
    await import("@com.synergy/frontend-backend-dashboard/builder/setupStore");
  companies =
    await import("@com.synergy/frontend-backend-dashboard/platform/companies");
  db = useMemoryDb(models);
}, 60_000);

beforeEach(async () => {
  db.clear();
  mails.length = 0;
  for (const [name, person] of Object.entries(PEOPLE)) {
    put("User", {
      _id: person._id,
      createdUserAuthId: `clerk_${name}`,
      firstName: name,
      lastName: "Muster",
      emailAddress: `${name}@example.com`,
      accessRights: [...person.rights],
      accessRightsSyncedAt: new Date(),
      montageTeamId: "montageTeamId" in person ? person.montageTeamId : null,
      status: "complete",
      createdAt: new Date(),
    });
  }
  put("Company", {
    _id: HOLZ,
    name: "Holz Muster",
    slug: "holz",
    state: "active",
    kind: "business",
    domains: [],
    look: {},
  });
  put("CompanyMember", {
    tenantId: HOLZ,
    userId: new Types.ObjectId(PEOPLE.hanna._id),
    accessRights: ["all:*"],
    montageTeamId: null,
    active: true,
    createdAt: new Date(),
  });
  put("Team", { _id: id(40), tenantId: "synergie", name: "Team Muster" });
  put("Submit", {
    _id: PROJECT,
    tenantId: "synergie",
    title: "Dach Muster",
    data: {},
    emailAddress: "karl@example.com",
    members: [
      { userUid: PEOPLE.mario._id, rights: ["read"] },
      { userUid: PEOPLE.otto._id, rights: ["read", "write"] },
    ],
    createdAt: new Date(),
  });
  put("Step", {
    _id: STEP,
    tenantId: "synergie",
    submitId: new Types.ObjectId(PROJECT),
    title: "Montage",
    visibility: "public",
    members: [{ userUid: PEOPLE.mario._id, rights: ["read"] }],
    tasks: [{ id: "t1", title: "Foto", order: 1, photos: [], done: false }],
    order: 1,
  });
  setSwitches("ownFields", "stepTasks", "menuEditor");
  await forgetCaches();
});

const setupRoute = () => import(`${API}/settings/setup/[part]/route`);

describe("a part of the setup", () => {
  const menu = {
    menu: { crew: { hidden: ["offers"], order: [], names: {} } },
  };
  const save = async (who: ReturnType<typeof as>, version = 0) =>
    call(
      who,
      await setupRoute(),
      { part: "menu" },
      { body: { value: menu, version } }
    );

  it("is for administrators, with the function switched on", async () => {
    expect((await save(as(null))).status).toBe(401);
    expect((await save(as("otto"))).status).toBe(403);
    expect((await save(as("olga"))).status).toBe(200);
    // Somebody else saved meanwhile.
    expect((await save(as("olga"))).status).toBe(409);
    setSwitches();
    await forgetCaches();
    expect((await save(as("olga"), 1)).status).toBe(404);
  });

  it("stays in the company", async () => {
    // Menü und Startseite is on for the operator only.
    await save(as("olga"));
    const other = await call(as("hanna", HOLZ), await setupRoute(), {
      part: "menu",
    });
    expect(other.status).toBe(404);
    const stored = await context.runAsCompany(HOLZ, () =>
      setupStore.readStoredSetup("menu")
    );
    expect(stored.version).toBe(0);
  });

  it("the standards for other companies are not here", async () => {
    const answer = await call(as("olga"), await setupRoute(), {
      part: "standards",
    });
    expect(answer.status).toBe(404);
  });
});

describe("own fields", () => {
  const field = (fieldId: string, over: object = {}) => ({
    id: fieldId,
    target: "project",
    type: "text",
    label: fieldId,
    seenBy: ["office", "crew", "customer"],
    changedBy: ["office", "customer"],
    onCard: true,
    ...over,
  });
  const fields = [
    field("zaehler"),
    field("intern", { seenBy: ["office"], changedBy: ["office"] }),
    field("datei", { type: "file", onCard: false }),
    field("notiz", {
      target: "task",
      seenBy: ["crew", "customer"],
      changedBy: ["crew", "customer"],
    }),
  ];
  const valuesRoute = () => import(`${API}/submits/[id]/custom-fields/route`);
  const at = { id: PROJECT };
  const read = async (person: Person | null, query = "?of=project") =>
    call(as(person), await valuesRoute(), at, { query });
  const write = async (person: Person, values: object, more: object = {}) =>
    call(as(person), await valuesRoute(), at, {
      body: { of: "project", values, ...more },
    });

  beforeEach(async () => {
    const saved = await call(
      as("olga"),
      await setupRoute(),
      { part: "customFields" },
      { body: { value: { fields }, version: 0 } }
    );
    expect(saved.status).toBe(200);
  });

  it("everybody gets only what is meant for them", async () => {
    await write("olga", { zaehler: "A1", intern: "Vorsicht" });
    const keys = async (person: Person) =>
      Object.keys((await read(person)).body.data.values[PROJECT]);
    expect(await keys("otto")).toEqual(["zaehler", "intern"]);
    expect(await keys("mario")).toEqual(["zaehler"]);
    expect(await keys("karl")).toEqual(["zaehler"]);
    expect(JSON.stringify((await read("karl")).body)).not.toContain("intern");
    expect((await read("fremd")).status).toBe(403);
    expect((await read(null)).status).toBe(401);
  });

  it("everybody changes only what they may", async () => {
    expect((await write("karl", { zaehler: "B2" })).status).toBe(200);
    expect((await write("karl", { intern: "x" })).status).toBe(400);
    expect((await write("mario", { zaehler: "x" })).status).toBe(400);
    expect((await write("fremd", { zaehler: "x" })).status).toBe(403);
    expect((await read("olga")).body.data.values[PROJECT]).toEqual({
      zaehler: "B2",
    });
  });

  it("a file has to be of this project", async () => {
    const file = (folder: string) => ({
      datei: [
        {
          name: "Plan.pdf",
          filePath: `/user-upload/dashboard/${folder}/synergy-upload-1a-Plan.pdf`,
        },
      ],
    });
    expect((await write("karl", file(id(99)))).status).toBe(400);
    expect((await write("karl", file(PROJECT))).status).toBe(200);
  });

  it("tasks are for the team, never for the customer", async () => {
    const task = { of: "task", step: STEP, task: "t1" };
    const saved = await write("mario", { notiz: "Leiter mit" }, task);
    expect(saved.body.data?.values ?? saved).toEqual({
      t1: { notiz: "Leiter mit" },
    });
    const query = `?of=task&step=${STEP}`;
    expect((await read("karl", query)).status).toBe(403);
    expect(
      (await write("mario", { notiz: "x" }, { ...task, task: "t9" })).status
    ).toBe(404);
  });

  it("the overview shows them on the card", async () => {
    await write("olga", { zaehler: "A1", intern: "Vorsicht" });
    const list = await import(`${API}/submits/route`);
    const cards = async (person: Person) =>
      (await call(as(person), list, {})).body.data[0].own?.card.map(
        ({ text }: { text: string }) => text
      );
    expect(await cards("olga")).toEqual(["A1", "Vorsicht"]);
    expect(await cards("karl")).toEqual(["A1"]);
  });

  it("without the function they are gone, the values stay", async () => {
    await write("olga", { zaehler: "A1" });
    setSwitches();
    await forgetCaches();
    expect((await read("olga")).status).toBe(404);
    expect(db.of("CustomValues").size).toBe(1);
  });

  it("a field removed for good takes its values along", async () => {
    await write("olga", { zaehler: "A1", intern: "Vorsicht" });
    const saved = await call(
      as("olga"),
      await setupRoute(),
      { part: "customFields" },
      { body: { value: { fields: fields.slice(1) }, version: 1 } }
    );
    expect(saved.status).toBe(200);
    const [stored] = Array.from(db.of("CustomValues").values());
    expect(stored.values).toEqual({ intern: "Vorsicht" });
  });
});

describe("own roles", () => {
  const role = {
    id: "planung",
    name: "Planung",
    description: "",
    rights: ["all:submits", "montage:*"],
  };
  const userRoute = () => import(`${API}/admin/users/[id]/route`);
  const change = async (who: Person, target: Person, body: object) =>
    call(
      as(who),
      await userRoute(),
      { id: PEOPLE[target]._id },
      {
        body,
        method: "PATCH",
      }
    );
  const saveRoles = async (roles: object[], version: number) =>
    call(
      as("olga"),
      await setupRoute(),
      { part: "roles" },
      {
        body: { value: { roles }, version },
      }
    );

  beforeEach(async () => {
    setSwitches("ownRoles", "menuEditor");
    await forgetCaches();
    expect((await saveRoles([role], 0)).status).toBe(200);
  });

  it("bring their rights, and follow when the role changes", async () => {
    const given = await change("olga", "otto", { roleId: "planung" });
    expect(given.body.data).toMatchObject({
      roleId: "planung",
      accessRights: role.rights,
    });
    await saveRoles([{ ...role, rights: ["all:submits"] }], 1);
    const user = db.of("User").get(PEOPLE.otto._id)!;
    expect(user.accessRights).toEqual(["all:submits"]);
    // In the Änderungsprotokoll of the person as well.
    const entries = Array.from(db.of("AuditLog").values());
    expect(
      entries.filter(
        (entry) =>
          entry.entityType === "user" &&
          String(entry.entityId) === PEOPLE.otto._id
      ).length
    ).toBe(3);
  });

  it("a tick by hand takes the person out of the role", async () => {
    await change("olga", "otto", { roleId: "planung" });
    const changed = await change("olga", "otto", {
      accessRights: ["all:submits"],
    });
    expect(changed.body.data.roleId).toBeNull();
  });

  it("are given by administrators, never to the last one of them", async () => {
    expect((await change("otto", "mario", { roleId: "planung" })).status).toBe(
      403
    );
    expect(
      (await change("olga", "olga", { roleId: "planung" })).body.error
    ).toBe("LAST_ADMIN");
    expect((await change("olga", "otto", { roleId: "weg" })).status).toBe(404);
  });

  it("decide what is shown", async () => {
    await change("olga", "otto", { roleId: "planung" });
    const hidden = { hidden: ["offers"], order: [], names: {} };
    await call(
      as("olga"),
      await setupRoute(),
      { part: "menu" },
      {
        body: { value: { menu: { "role:planung": hidden } }, version: 0 },
      }
    );
    const me = await import(`${API}/me/route`);
    const read = async () =>
      (await call(as("otto"), me, {})).body.data.arrangement?.menu;
    expect(await read()).toMatchObject({ hidden: ["offers"] });
    setSwitches("menuEditor");
    await forgetCaches();
    expect((await read())?.hidden ?? []).toEqual([]);
  });
});

describe("own texts", () => {
  const text = { subject: "Neues von {{firma.name}}", body: "Hallo!" };
  const test = async (who: ReturnType<typeof as>, body: object) =>
    call(
      who,
      await import(`${API}/settings/texts/test/route`),
      {},
      { body, method: "POST" }
    );
  const save = async (texts: object, version = 0) =>
    call(
      as("olga"),
      await setupRoute(),
      { part: "texts" },
      { body: { value: { texts }, version } }
    );

  beforeEach(async () => {
    setSwitches("mailTexts");
    await forgetCaches();
  });

  it("go out as written, until the function is switched off", async () => {
    const { ownText } =
      await import("@com.synergy/frontend-backend-dashboard/builder/ownText");
    const read = () => context.runAsCompany("synergie", () => ownText("offer"));
    expect(await read()).toBeNull();
    expect((await save({ offer: text })).status).toBe(200);
    await forgetCaches();
    expect(await read()).toMatchObject({
      ...text,
      common: { "firma.name": "Synergie Montagen" },
    });
    setSwitches();
    await forgetCaches();
    expect(await read()).toBeNull();
  });

  it("an unknown placeholder is refused by its field", async () => {
    const answer = await save({ offer: { ...text, body: "{{kunde.iban}}" } });
    expect(answer.status).toBe(400);
    expect(answer.body.fields).toHaveProperty(["offer.body"]);
  });

  it("a test mail goes to the person who asks and nowhere else", async () => {
    const answer = await test(as("olga"), {
      key: "offer",
      ...text,
      to: "fremd@example.com",
    });
    expect(answer.body).toEqual({
      success: true,
      data: { to: "olga@example.com" },
    });
    expect(mails).toEqual([
      expect.objectContaining({
        to: "olga@example.com",
        subject: "Test: Neues von Synergie Montagen",
      }),
    ]);
    expect((await test(as("otto"), { key: "offer", ...text })).status).toBe(
      403
    );
    expect(
      (await test(as("olga"), { key: "offerClosing", subject: "", body: "x" }))
        .status
    ).toBe(400);
    setSwitches();
    await forgetCaches();
    expect((await test(as("olga"), { key: "offer", ...text })).status).toBe(
      404
    );
    expect(mails).toHaveLength(1);
  });
});

describe("rules", () => {
  const rule = {
    id: "aufgabe",
    name: "Aufgabe bei neuem Schritt",
    isOn: true,
    trigger: { kind: "event", event: "stepChanged" },
    conditions: [{ kind: "person", is: true, personId: PEOPLE.otto._id }],
    actions: [{ kind: "task", title: "Anrufen", needsPhoto: false }],
  };
  const save = async (rules: object[], who = as("olga"), version = 0) =>
    call(
      who,
      await setupRoute(),
      { part: "automations" },
      { body: { value: { rules }, version } }
    );
  const test = async (who: ReturnType<typeof as>, asked: object) =>
    call(
      who,
      await import(`${API}/settings/automations/test/route`),
      {},
      { body: { rule: asked }, method: "POST" }
    );
  const runs = async (who: ReturnType<typeof as>) =>
    call(who, await import(`${API}/settings/automations/runs/route`), {});
  const stepChanged = async () => {
    const { emitEvent } =
      await import("@com.synergy/frontend-backend-dashboard/platform/events");
    await context.runAsCompany("synergie", () =>
      emitEvent("stepChanged", {
        submitId: PROJECT,
        byUserId: null,
        stepId: STEP,
        previousStepId: null,
      })
    );
  };
  const tasks = () => db.of("Step").get(STEP)?.tasks ?? [];

  beforeEach(async () => {
    db.of("Submit").get(PROJECT)!.currentStepId = new Types.ObjectId(STEP);
    setSwitches("automations", "stepTasks");
    await forgetCaches();
  });

  it("run once they are saved, and say so afterwards", async () => {
    expect((await save([rule])).status).toBe(200);
    await forgetCaches();
    await stepChanged();
    expect(tasks().map(({ title }: { title: string }) => title)).toEqual([
      "Foto",
      "Anrufen",
    ]);
    const list = await runs(as("olga"));
    expect(list.body.data).toEqual([
      expect.objectContaining({ ruleId: "aufgabe", state: "done" }),
    ]);
    // The server decides since when a rule counts, not the browser.
    const stored = await call(as("olga"), await setupRoute(), {
      part: "automations",
    });
    expect(stored.body.data.value.rules[0].since).toMatch(/^20/);
  });

  it("are for administrators, with the function switched on", async () => {
    expect((await save([rule], as("otto"))).status).toBe(403);
    expect((await test(as("otto"), rule)).status).toBe(403);
    expect((await runs(as("otto"))).status).toBe(403);
    expect((await runs(as(null))).status).toBe(401);
    // The other company has not switched it on.
    expect((await runs(as("hanna", HOLZ))).status).toBe(404);
    await save([rule]);
    setSwitches("stepTasks");
    await forgetCaches();
    await stepChanged();
    expect(tasks()).toHaveLength(1);
    expect((await test(as("olga"), rule)).status).toBe(404);
  });

  it("trying one out needs only „Wenn“, and changes nothing", async () => {
    const weekly = {
      ...rule,
      name: "",
      actions: [],
      trigger: { kind: "weekly", weekday: 1, each: "project" },
    };
    const answer = await test(as("olga"), weekly);
    expect(answer.body.data).toMatchObject({ days: 30, isCut: false });
    // Four or five Mondays, one open project.
    expect([4, 5]).toContain(answer.body.data.count);
    expect(db.of("AutomationRun").size).toBe(0);
    const unfinished = await test(as("olga"), {
      ...weekly,
      conditions: [{ kind: "person", is: true, personId: "" }],
    });
    expect(unfinished.status).toBe(400);
    expect(unfinished.body.fields).toHaveProperty(["conditions.0"]);
  });
});

describe("the history of the settings", () => {
  const history = () => import(`${API}/settings/history/route`);
  const packages = () => import(`${API}/settings/package/route`);
  const hide = (...hidden: string[]) => ({
    menu: { crew: { hidden, order: [], names: {} } },
  });
  const save = async (value: object, version: number) =>
    call(
      as("olga"),
      await setupRoute(),
      { part: "menu" },
      { body: { value, version } }
    );
  const list = async (who = as("olga"), query = "") =>
    call(who, await history(), {}, { query });
  const restore = async (body: object, who = as("olga")) =>
    call(who, await history(), {}, { body, method: "POST" });

  beforeEach(async () => {
    setSwitches("menuEditor", "settingsHistory");
    await forgetCaches();
    await save(hide("offers"), 0);
    await save(hide("teams"), 1);
  });

  it("says who changed what, and brings a version back", async () => {
    const { data } = (await list()).body;
    expect(data.areas).toEqual([{ key: "menu", name: "Menü und Startseite" }]);
    expect(data.people[PEOPLE.olga._id]).toBe("olga Muster");
    const [now, before] = data.versions;
    expect([now.isCurrent, before.isCurrent]).toEqual([true, false]);

    const look = await restore({ id: before._id, isTry: true });
    expect(look.body.data.changes).toHaveLength(1);
    expect((await list()).body.data.versions).toHaveLength(3);

    expect((await restore({ id: before._id })).status).toBe(200);
    const stored = await call(as("olga"), await setupRoute(), { part: "menu" });
    expect(stored.body.data.value.menu.crew.hidden).toEqual(["offers"]);
    const [entry] = Array.from(db.of("AuditLog").values()).slice(-1);
    expect(entry.label).toBe("Menü und Startseite – Fassung wiederhergestellt");
  });

  it("is for administrators, of this company, while it is on", async () => {
    const { versions } = (await list()).body.data;
    expect((await list(as("otto"))).status).toBe(403);
    expect((await restore({ id: versions[1]._id }, as("otto"))).status).toBe(
      403
    );
    expect((await list(as("hanna", HOLZ))).status).toBe(404);
    // Of a function that is switched off nothing comes back.
    setSwitches("settingsHistory");
    await forgetCaches();
    expect((await restore({ id: versions[1]._id })).status).toBe(409);
    setSwitches();
    await forgetCaches();
    expect((await list()).status).toBe(404);
  });

  it("no version of another company", async () => {
    const { versions } = (await list()).body.data;
    db.of("FeatureSettings").set(`features:${HOLZ}`, {
      _id: `features:${HOLZ}`,
      tenantId: HOLZ,
      features: {
        menuEditor: { on: true, config: {} },
        settingsHistory: { on: true, config: {} },
      },
    });
    await forgetCaches();
    const other = await list(as("hanna", HOLZ));
    expect(other.status).toBe(200);
    expect(other.body.data.versions).toEqual([]);
    expect(
      (await restore({ id: versions[1]._id }, as("hanna", HOLZ))).status
    ).toBe(404);
  });

  it("the setup leaves as a file, for administrators only", async () => {
    expect((await call(as("otto"), await packages(), {})).status).toBe(403);
    const file = (await call(as("olga"), await packages(), {})).body.data;
    expect(Object.keys(file.areas)).toContain("menu");
    expect(file.areas).not.toHaveProperty("company");
    const put = async (body: object, who = as("olga")) =>
      call(who, await packages(), {}, { body, method: "POST" });
    expect((await put({ package: file }, as("otto"))).status).toBe(403);
    expect((await put({ package: { any: "thing" } })).status).toBe(400);
    await save(hide(), 2);
    const answer = await put({ package: file, areas: ["menu"] });
    expect(answer.body.data.parts).toMatchObject([{ area: "menu" }]);
    const stored = await call(as("olga"), await setupRoute(), { part: "menu" });
    expect(stored.body.data.value.menu.crew.hidden).toEqual(["teams"]);
  });

  it("the Startpaket is up to the operator", async () => {
    const starter = await import(`${API}/operator/starter/route`);
    const put = (who: ReturnType<typeof as>) =>
      call(
        who,
        starter,
        {},
        { body: { kind: "subcontractor", package: "own" } }
      );
    expect((await put(as("otto"))).status).toBe(403);
    expect((await put(as("hanna", HOLZ))).status).toBeGreaterThanOrEqual(403);
    const answer = await put(as("olga"));
    expect(answer.body.data).toMatchObject({
      subcontractor: { name: "Eigene Einstellungen" },
      business: null,
    });
    // Not through the route of the companies.
    expect(
      (await call(as("olga"), await setupRoute(), { part: "starter" })).status
    ).toBe(404);
  });
});

it("the text for the assistant is for administrators, up to 4,000 characters", async () => {
  const save = async (text: string, who = as("olga"), version = 0) =>
    call(
      who,
      await setupRoute(),
      { part: "assistant" },
      { body: { value: { text }, version } }
    );
  setSwitches("assistantKnowledge");
  await forgetCaches();
  expect((await save("Wir montieren.", as("otto"))).status).toBe(403);
  expect((await save("x".repeat(4001))).body.fields).toHaveProperty("text");
  expect((await save("Wir montieren.")).body.data.value).toEqual({
    text: "Wir montieren.",
  });
  setSwitches();
  await forgetCaches();
  expect((await save("Neu", as("olga"), 1)).status).toBe(404);
});
