import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  HOLZ_STEP,
  id,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PRIVATE_STEP,
  PROJECT,
  STEP,
  type World,
} from "./dailyWorld";

vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard/tasks";
const list = () => import(`${API}/route`);
const one = () => import(`${API}/[taskId]/route`);
const people = () => import(`${API}/people/route`);
type Who = Person | null | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const task = (title: string, createdBy: Person, more: object = {}) =>
  world.put("Task", {
    title,
    note: "",
    submitId: null,
    assigneeId: null,
    dueDate: null,
    repeat: null,
    seriesId: null,
    state: "open",
    photos: [],
    createdBy: oid(PEOPLE[createdBy]._id),
    words: [title.toLowerCase()],
    revision: 0,
    createdAt: new Date(),
    ...more,
  });
const responsible = (person: Person) => ({
  assigneeId: oid(PEOPLE[person]._id),
});
const inProject = (submitId: string) => ({ submitId: oid(submitId) });

beforeEach(async () => {
  await world.reset();
  await world.setSwitches({ allTasks: true, stepTasks: true });
  await world.setSwitches({ allTasks: true, stepTasks: true }, HOLZ);
});

const titles = async (who: Who, query = "?who=all"): Promise<string[]> => {
  const { status, body } = await world.call(who, await list(), {}, { query });
  expect(status).toBe(200);
  return body.data.rows.map(({ title }: { title: string }) => title).sort();
};
const save = async (who: Who, body: object) =>
  world.call(who, await list(), {}, { body });
const change = async (who: Who, taskId: string, body: object) =>
  world.call(who, await one(), { taskId }, { body, method: "PATCH" });

describe("who sees which task", () => {
  beforeEach(() => {
    task("Lager aufräumen", "olga");
    task("Privat von Petra", "petra");
    task("Für Mario", "olga", {
      ...inProject(OTHER_PROJECT),
      ...responsible("mario"),
    });
    task("Karls Dach", "olga", inProject(PROJECT));
    task("Garage", "olga", inProject(OTHER_PROJECT));
    task("Stall", "hanna", { ...inProject(HOLZ_PROJECT), tenantId: HOLZ });
  });

  it("each person the own ones, the office those of its projects", async () => {
    const all = [
      "Für Mario",
      "Garage",
      "Karls Dach",
      "Lager aufräumen",
      "Privat von Petra",
    ];
    expect(await titles("olga")).toEqual(all);
    expect(await titles("otto")).toEqual(all);
    expect(await titles("petra")).toEqual([
      "Für Mario",
      "Garage",
      "Privat von Petra",
    ]);
    // Takes part in PROJECT, but is not the office.
    expect(await titles("mario")).toEqual(["Für Mario"]);
    expect(await titles(["hanna", HOLZ])).toEqual(["Stall"]);
  });

  it("customers and strangers get nothing at all", async () => {
    for (const person of ["karl", "fremd"] as const) {
      expect((await world.call(person, await list())).status).toBe(403);
      expect((await save(person, { title: "Neu" })).status).toBe(403);
    }
    expect((await world.call(null, await list())).status).toBe(401);
    await world.setSwitches({});
    expect((await world.call("olga", await list())).status).toBe(404);
  });

  it("the project is named only to who may open it", async () => {
    const { body } = await world.call(
      "mario",
      await list(),
      {},
      {
        query: "?who=me",
      }
    );
    expect(body.data.rows).toMatchObject([
      { title: "Für Mario", projectName: null, mayEdit: false, mayTick: true },
    ]);
  });

  it("nobody reaches a task over its id", async () => {
    const stall = world.list("Task").find(({ title }) => title === "Stall")!;
    const garage = world.list("Task").find(({ title }) => title === "Garage")!;
    expect(
      (await change("olga", String(stall._id), { state: "done" })).status
    ).toBe(404);
    expect(
      (await change("mario", String(garage._id), { state: "done" })).status
    ).toBe(404);
    const deleted = await world.call(
      ["hanna", HOLZ],
      await one(),
      { taskId: String(garage._id) },
      { method: "DELETE" }
    );
    expect(deleted.status).toBe(404);
    expect(world.list("Task")).toHaveLength(6);
  });
});

describe("tasks of steps", () => {
  beforeEach(() => {
    const tasks = (title: string) => ({
      tasks: [
        { id: "a", title, order: 1, done: false, photos: [] },
        { id: "b", title: `${title} fertig`, order: 2, done: true, photos: [] },
      ],
    });
    // The current step of PROJECT.
    Object.assign(world.get("Step", STEP)!, tasks("Leiter holen"));
    // Later, and nobody is responsible: not yet.
    Object.assign(world.get("Step", PRIVATE_STEP)!, tasks("Preise prüfen"));
    Object.assign(world.get("Step", HOLZ_STEP)!, {
      ...tasks("Balken"),
      dueDate: "2027-01-02",
    });
  });

  it("stand in the list while their step goes on or is planned", async () => {
    expect(await titles("olga")).toEqual(["Leiter holen"]);
    Object.assign(world.get("Step", PRIVATE_STEP)!, responsible("otto"));
    expect(await titles("olga")).toEqual(["Leiter holen", "Preise prüfen"]);
    expect(await titles("otto", "?who=me")).toEqual(["Preise prüfen"]);
    // Only of steps they take part in, and never for the customer's side.
    expect(await titles("mario")).toEqual(["Leiter holen"]);
    expect(await titles("petra")).toEqual([]);
    expect(await titles(["hanna", HOLZ])).toEqual(["Balken"]);
    expect(await titles("olga", "?who=all&project=without")).toEqual([]);
  });

  it("not those of steps that are done", async () => {
    Object.assign(world.get("Submit", PROJECT)!, {
      currentStepId: oid(PRIVATE_STEP),
    });
    expect(await titles("olga")).toEqual(["Preise prüfen"]);
  });
});

describe("a new task", () => {
  it("goes to somebody who may open the project", async () => {
    const saved = await save("olga", {
      title: "Dachluke messen",
      submitId: PROJECT,
      assigneeId: PEOPLE.mario._id,
      dueDate: "2027-02-01",
    });
    expect(saved.status).toBe(201);
    const refused = await save("olga", {
      title: "Dachluke messen",
      submitId: OTHER_PROJECT,
      assigneeId: PEOPLE.mario._id,
    });
    expect(refused.status).toBe(400);
    expect(refused.body.fields).toHaveProperty("assigneeId");
    // Neither the customer nor somebody of another company.
    for (const person of ["karl", "hanna"] as const) {
      const answer = await save("olga", {
        title: "Neu",
        assigneeId: PEOPLE[person]._id,
      });
      expect(answer.status, person).toBe(400);
    }
  });

  it("only in projects the person may read", async () => {
    for (const submitId of [PROJECT, HOLZ_PROJECT, id(99)]) {
      const answer = await save("petra", { title: "Neu", submitId });
      expect(answer.body.fields, submitId).toHaveProperty("submitId");
    }
  });

  it("Monteure write down tasks only for themselves", async () => {
    const names = async (who: Who) =>
      (await world.call(who, await people())).body.data.people.map(
        ({ name }: { name: string }) => name
      );
    expect(await names("mario")).toEqual(["Mario Muster"]);
    expect(await names("olga")).toContain("Mario Muster");
    expect(await names("olga")).not.toContain("Karl Muster");
    expect(await names("olga")).not.toContain("Hanna Muster");
    expect(await names(["hanna", HOLZ])).toEqual(["Hanna Muster"]);
  });
});

describe("changing a task", () => {
  it("done with a rhythm brings the next one, once", async () => {
    await save("otto", {
      title: "Lager zählen",
      dueDate: "2020-01-31",
      repeat: "monthly",
    });
    const [first] = world.list("Task");
    const taskId = String(first._id);
    await change("otto", taskId, { state: "done" });
    await change("otto", taskId, { state: "open" });
    await change("otto", taskId, { state: "done" });
    const [, next, ...others] = world.list("Task");
    expect(others).toEqual([]);
    expect(next).toMatchObject({ state: "open", title: "Lager zählen" });
    expect(next.dueDate > new Date().toISOString().slice(0, 8)).toBe(true);
    // The done one is shown on the board for a while.
    expect(await titles("otto", "?who=me")).toEqual(["Lager zählen"]);
    expect(await titles("otto", "?who=me&done=1")).toHaveLength(2);
  });

  it("who is responsible sets the state, but does not rewrite it", async () => {
    const taskId = task("Kabel", "olga", responsible("mario"));
    expect((await change("mario", taskId, { state: "doing" })).status).toBe(
      200
    );
    expect(world.get("Task", taskId)?.state).toBe("doing");
    const answer = await change("mario", taskId, {
      title: "Etwas anderes",
      revision: 1,
    });
    expect(answer.status).toBe(403);
  });

  it("two people at the same time: the second one is told", async () => {
    const taskId = task("Kabel", "olga");
    const input = { title: "Kabel kaufen", revision: 0 };
    expect((await change("olga", taskId, input)).status).toBe(200);
    expect((await change("otto", taskId, input)).status).toBe(409);
  });
});

describe("who leaves a project", () => {
  it("is no longer responsible for its tasks", async () => {
    const there = { ...inProject(OTHER_PROJECT), ...responsible("petra") };
    const garage = task("Garage", "olga", there);
    const own = task("Eigenes", "petra", responsible("petra"));
    const { leaveSubmitContent } =
      await import("../../../app/[locale]/api/dashboard/_memberAccounts");
    const submit = world.get("Submit", OTHER_PROJECT) as any;
    await world.in("synergie", () =>
      leaveSubmitContent(OTHER_PROJECT, submit, [], {
        userId: "x",
        dbUserId: PEOPLE.olga._id,
      })
    );
    expect(world.get("Task", garage)?.assigneeId).toBeNull();
    expect(world.get("Task", own)?.assigneeId).not.toBeNull();
  });
});

describe("the search", () => {
  it("finds tasks, only those the person sees", async () => {
    await world.setSwitches({
      stepTasks: true,
      allTasks: true,
      globalSearch: true,
    });
    await save("petra", { title: "Zählerkasten öffnen" });
    const route =
      await import("../../../app/[locale]/api/dashboard/search/route");
    const found = async (who: Who) =>
      (
        await world.call(who, route, {}, { query: "?q=zaehlerkasten" })
      ).body.data.hits.map(({ title }: { title: string }) => title);
    expect(await found("petra")).toEqual(["Zählerkasten öffnen"]);
    expect(await found("otto")).toEqual(["Zählerkasten öffnen"]);
    expect(await found("mario")).toEqual([]);
    expect(await found("karl")).toEqual([]);
  });
});
