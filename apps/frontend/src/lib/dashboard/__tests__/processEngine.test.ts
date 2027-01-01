import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  mails,
  oid,
  OTHER_PROJECT,
  PROJECT,
  type World,
} from "./dailyWorld";
import {
  approval,
  inDays,
  mailTo,
  pauseOf,
  process as ablauf,
  Processes,
  taskFor,
  waitFor,
} from "./processWorld";

vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const engine = () =>
  import("@com.synergy/frontend-backend-dashboard/processes/engine");
const store = () =>
  import("@com.synergy/frontend-backend-dashboard/processes/runStore");

const ON = { processes: true, stepTasks: true, allTasks: true } as const;

let world: World;
let p: Processes;
beforeAll(async () => {
  world = await createWorld();
  p = new Processes(world);
  // So that the first test does not wait for it.
  await Promise.all([engine(), store()]);
  await import("@com.synergy/frontend-backend-dashboard/processes/hourly");
}, 60_000);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});
const accepted = (offerId = "a", where: object = {}) =>
  p.happens("offerAccepted", { offerId }, where);

describe("when something happens", () => {
  it("runs block after block, each once per occasion", async () => {
    await p.set([ablauf([taskFor("a"), mailTo("b")])]);
    await accepted();
    await accepted();
    expect(p.runs()).toEqual([
      expect.objectContaining({ state: "done", at: null }),
    ]);
    expect(p.steps()).toEqual(["a: done", "b: done"]);
    expect(p.tasks()).toEqual(["Aufgabe a"]);
    expect(mails.map(({ to }) => to)).toEqual(["karl@example.com"]);
    await accepted("b");
    expect(p.runs()).toHaveLength(2);
  });

  it("does nothing while it is off, paused, a draft or does not apply", async () => {
    const one = ablauf([taskFor("a")]);
    await p.set([one]);
    await world.setSwitches({});
    await accepted("1");
    await world.setSwitches(ON);
    await p.set([one], { isPaused: true });
    await accepted("2");
    await p.set([{ ...one, isOn: false }]);
    await accepted("3");
    await p.set([
      {
        ...one,
        conditions: [{ kind: "step", is: true, title: "Ganz woanders" }],
      },
    ]);
    await accepted("4");
    expect(p.runs()).toEqual([]);
  });

  it("nothing begins or goes on because of an import", async () => {
    const { duringImport } =
      await import("@com.synergy/frontend-backend-dashboard/platform/viaImport");
    await p.set([ablauf([taskFor("a")])]);
    await duringImport(() => p.happens("offerAccepted", { offerId: "a" }));
    await p.happens("offerAccepted", { offerId: "a", viaImport: true });
    expect(p.runs()).toEqual([]);
    await p.set([
      ablauf([waitFor("w", ["offerDeclined"])], {
        trigger: { kind: "event", event: "offerAccepted" },
      }),
    ]);
    await accepted();
    await duringImport(() => p.happens("offerDeclined", { offerId: "a" }));
    await p.happens("offerDeclined", { offerId: "a", viaImport: true });
    expect(p.runs()).toMatchObject([{ state: "waiting" }]);
  });

  it("nothing ever begins in the sample project, nor by the clock", async () => {
    const submits = world.db.of("Submit");
    submits.set(PROJECT, { ...submits.get(PROJECT)!, isSample: true });
    await p.set([ablauf([taskFor("a"), mailTo("b")])]);
    await accepted();
    await p.set([
      ablauf([mailTo("a")], {
        trigger: {
          kind: "schedule",
          every: "day",
          weekday: 1,
          each: "project",
        },
      }),
    ]);
    await p.hourly(new Date("2027-06-01T07:00:00Z"));
    expect(
      world.list("ProcessRun").map(({ submitId }) => String(submitId))
    ).toEqual([OTHER_PROJECT]);
    expect(mails.map(({ to }) => to)).not.toContain("karl@example.com");
  });

  it("the same process runs once in a project at a time", async () => {
    await p.set([ablauf([pauseOf("w", 2), taskFor("a")])]);
    await accepted("1");
    await accepted("2");
    await accepted("other", { submitId: OTHER_PROJECT });
    expect(p.runs().map(({ state }) => state)).toEqual(["waiting", "waiting"]);
  });

  it("each company has its own, and only for its own projects", async () => {
    await p.set([ablauf([taskFor("a", "Von uns")])]);
    await p.set([ablauf([taskFor("a", "Von Holz")])], { company: HOLZ });
    await accepted("a", { submitId: HOLZ_PROJECT, company: HOLZ });
    expect(p.tasks()).toEqual(["Von Holz"]);
    expect(world.list("ProcessRun")).toMatchObject([{ tenantId: HOLZ }]);
    expect(world.list("ProcessStep")).toMatchObject([{ tenantId: HOLZ }]);
    // The id alone does not open it from another company.
    const { advance } = await engine();
    const { findRun } = await store();
    const runId = String(p.run()._id);
    expect(await world.in("synergie", () => findRun(runId))).toBeNull();
    await world.in("synergie", () => advance(runId));
    expect(p.tasks()).toEqual(["Von Holz"]);
  });
});

describe("waiting", () => {
  it("goes on at once with what it waited for", async () => {
    await p.set([
      ablauf([
        waitFor("w", ["offerDeclined"], 3, [taskFor("spaet")]),
        taskFor("z"),
      ]),
    ]);
    await accepted();
    expect(p.runs()).toMatchObject([{ state: "waiting", at: "w" }]);
    await p.happens("offerDeclined", { offerId: "a" });
    expect(p.steps()).toEqual(["w: done", "z: done"]);
  });

  it("goes the other way when nothing comes in time", async () => {
    await p.set([
      ablauf([
        waitFor("w", ["offerDeclined"], 3, [taskFor("spaet")]),
        taskFor("z"),
      ]),
    ]);
    await accepted();
    await p.hourly(inDays(2));
    expect(p.runs()).toMatchObject([{ state: "waiting", at: "w" }]);
    await p.hourly(inDays(4));
    expect(p.tasks()).toEqual(["Aufgabe spaet", "Aufgabe z"]);
    expect(p.runs()).toMatchObject([{ state: "done" }]);
  });

  it("finds later what was lost on the way", async () => {
    await p.set([ablauf([waitFor("w", ["offerDeclined"], 30), taskFor("z")])]);
    await accepted();
    // Nobody heard it, e.g. because the server stopped.
    world.put("Offer", {
      submitId: oid(PROJECT),
      number: 1,
      version: 1,
      answer: { accepted: false, at: inDays(0.5) },
    });
    const { happenedSince } =
      await import("@com.synergy/frontend-backend-dashboard/processes/facts");
    const found = await world.in("synergie", () =>
      happenedSince(["offerDeclined"], PROJECT, inDays(-1), inDays(1))
    );
    await p.hourly(inDays(2));
    expect([found, p.runs()[0].state]).toEqual(["offerDeclined", "done"]);
  });

  it("waits some days by the calendar, and until all that was asked for is there", async () => {
    await p.set([
      ablauf([
        pauseOf("tage", 2),
        {
          id: "alles",
          kind: "wait",
          until: { kind: "requests" },
          late: { days: 5, blocks: [taskFor("anrufen")] },
        },
      ]),
    ]);
    await accepted();
    const requestId = world.put("ProjectRequest", {
      submitId: oid(PROJECT),
      kind: "text",
      to: "customer",
      title: "Zählernummer",
      state: "open",
      isRequired: true,
      history: [],
      files: [],
      createdAt: new Date(),
    });
    await p.hourly(inDays(3));
    expect(p.runs()).toMatchObject([{ state: "waiting", at: "alles" }]);
    world.get("ProjectRequest", requestId)!.state = "accepted";
    await p.happens("requestAccepted", { requestId });
    expect(p.runs()).toMatchObject([{ state: "done" }]);
    expect(p.tasks()).toEqual([]);
  });

  it("goes on when the office withdraws the last thing it waits for", async () => {
    await p.set([
      ablauf([{ id: "alles", kind: "wait", until: { kind: "requests" } }]),
    ]);
    const ask = (title: string) =>
      world.put("ProjectRequest", {
        submitId: oid(PROJECT),
        kind: "text",
        to: "customer",
        title,
        state: "open",
        isRequired: true,
        history: [],
        files: [],
        createdAt: new Date(),
      });
    const both = [ask("Zählernummer"), ask("Baujahr")];
    await accepted();
    const { requestWithdrawn } =
      await import("@com.synergy/frontend-backend-dashboard/processes/receive");
    const withdraw = async (requestId: string) => {
      world.get("ProjectRequest", requestId)!.state = "withdrawn";
      await world.in("synergie", () => requestWithdrawn(PROJECT));
    };
    await withdraw(both[0]);
    expect(p.runs()).toMatchObject([{ state: "waiting", at: "alles" }]);
    await withdraw(both[1]);
    expect(p.runs()).toMatchObject([{ state: "done" }]);
  });

  it("ends with the project: closed or deleted", async () => {
    await p.set([ablauf([pauseOf("w", 2), taskFor("a")])]);
    await accepted();
    await accepted("other", { submitId: OTHER_PROJECT });
    world.put("ProjectClosing", {
      submitId: oid(PROJECT),
      closedAt: new Date(),
    });
    await p.happens("projectClosed");
    world.db.of("Submit").delete(OTHER_PROJECT);
    await p.hourly(inDays(3));
    expect(p.runs()).toMatchObject([
      { state: "ended", note: "Das Projekt ist abgeschlossen." },
      { state: "ended", note: "Das Projekt gibt es nicht mehr." },
    ]);
    expect(p.tasks()).toEqual([]);
  });

  it("what waits for the closing goes on after it", async () => {
    await p.set([
      ablauf([
        waitFor("w", ["projectClosed"], 90),
        pauseOf("t", 3),
        mailTo("m"),
      ]),
    ]);
    await accepted();
    world.put("ProjectClosing", {
      submitId: oid(PROJECT),
      closedAt: new Date(),
    });
    await p.happens("projectClosed");
    expect(p.runs()).toMatchObject([{ state: "waiting", at: "t" }]);
    await p.hourly(inDays(4));
    expect(mails).toHaveLength(1);
  });
});

describe("branches", () => {
  const branch = (id: string, paths: object[], otherwise: object[] = []) => ({
    id,
    kind: "branch",
    paths,
    otherwise,
  });
  it("the first way that is right, else the last one", async () => {
    await p.set([
      ablauf([
        branch(
          "weg",
          [
            {
              id: "w1",
              conditions: [{ kind: "step", is: true, title: "Gibt es nicht" }],
              blocks: [taskFor("eins")],
            },
            {
              id: "w2",
              conditions: [
                { kind: "step", is: true, title: "Montage vorbereiten" },
              ],
              blocks: [taskFor("zwei")],
            },
          ],
          [taskFor("sonst")]
        ),
        taskFor("z"),
      ]),
    ]);
    await accepted();
    await accepted("other", { submitId: OTHER_PROJECT });
    expect(p.tasks()).toEqual([
      "Aufgabe zwei",
      "Aufgabe z",
      "Aufgabe sonst",
      "Aufgabe z",
    ]);
  });

  it("knows what the last „Warten“ was over with", async () => {
    await p.set([
      ablauf([
        waitFor("w", ["offerDeclined", "stepChanged"]),
        branch("weg", [
          {
            id: "w1",
            conditions: [
              { kind: "happened", is: true, event: "offerDeclined" },
            ],
            blocks: [{ id: "aus", kind: "end", note: "Abgelehnt." }],
          },
        ]),
        taskFor("z"),
      ]),
    ]);
    await accepted();
    await p.happens("offerDeclined", { offerId: "a" });
    expect(p.runs()).toMatchObject([{ state: "done", note: "Abgelehnt." }]);
    expect(p.tasks()).toEqual([]);
  });
});

describe("exactly once", () => {
  it("two at the same time do each block once", async () => {
    await p.set([ablauf([pauseOf("w", 1), mailTo("m"), taskFor("a")])]);
    await accepted();
    await Promise.all([p.hourly(inDays(2)), p.hourly(inDays(2))]);
    await p.hourly(inDays(2));
    expect(mails).toHaveLength(1);
    expect(p.tasks()).toHaveLength(1);
  });

  const stoppedInTheMiddleOf = async (blockId: string) => {
    const run = p.run();
    Object.assign(run, {
      state: "running",
      blockId,
      wait: null,
      dueAt: new Date(0),
      // Somebody was at it, and never came back.
      lease: "gone",
      busyUntil: inDays(0.5),
    });
    world.put("ProcessStep", {
      runId: run._id,
      blockId,
      processId: "ablauf",
      submitId: run.submitId,
      kind: "action",
      state: "running",
      tries: 1,
      at: new Date(),
      endedAt: null,
      text: "",
      deeds: [],
      cost: 0,
    });
  };

  it("after a stop in the middle a mail is not sent again, somebody looks", async () => {
    await p.set([ablauf([pauseOf("w", 1), mailTo("m"), taskFor("a")])]);
    await accepted();
    await stoppedInTheMiddleOf("m");
    // While somebody may still be at it nobody else begins.
    await p.hourly(inDays(0.2));
    expect(p.runs()).toMatchObject([{ state: "running" }]);
    await p.hourly(inDays(1));
    expect(mails.filter(({ to }) => to === "karl@example.com")).toEqual([]);
    expect(p.runs()).toMatchObject([
      { state: "stuck", at: "m", note: expect.stringContaining("nachsehen") },
    ]);
    expect(p.tasks()).toEqual([]);
  });

  it("what can be done again without harm is, and stands there once", async () => {
    await p.set([ablauf([pauseOf("w", 1), taskFor("a"), taskFor("b")])]);
    await accepted();
    await stoppedInTheMiddleOf("a");
    await p.hourly(inDays(1));
    expect(p.tasks()).toEqual(["Aufgabe a", "Aufgabe b"]);
    Object.assign(p.run(), {
      state: "running",
      blockId: "a",
      dueAt: new Date(0),
    });
    world.list("ProcessStep").find(({ blockId }) => blockId === "a")!.state =
      "running";
    await p.hourly(inDays(2));
    // Its id is the same, so the store refuses a second one.
    expect(p.tasks()).toEqual(["Aufgabe a", "Aufgabe b"]);
  });

  it("a person who stops it is stronger than who is at it", async () => {
    await p.set([ablauf([pauseOf("w", 1), taskFor("a"), taskFor("b")])]);
    await accepted();
    const { takeRun, saveRun, LostRun } = await store();
    const runId = String(p.run()._id);
    await world.in("synergie", async () => {
      const run = (await takeRun(runId, new Date()))!;
      const { stop, openRun } =
        await import("@com.synergy/frontend-backend-dashboard/processes/control");
      await stop(await openRun(runId, PROJECT), new Date());
      await expect(saveRun(run, { blockId: "a" }, new Date())).rejects.toThrow(
        LostRun
      );
    });
    await p.hourly(inDays(3));
    expect(p.runs()).toMatchObject([{ state: "stopped" }]);
    expect(p.tasks()).toEqual([]);
  });
});

describe("when something does not work", () => {
  it("is tried again with more time in between, then somebody is told", async () => {
    await p.set([ablauf([mailTo("m"), taskFor("a")])]);
    const { state } = await import("./dailyWorld");
    state.mailFails = true;
    await accepted();
    expect(p.runs()).toMatchObject([{ state: "waiting", waits: "retry" }]);
    await p.hourly(new Date(Date.now() + 5 * 60_000));
    expect(world.list("ProcessStep")[0].tries).toBe(1);
    await p.hourly(new Date(Date.now() + 16 * 60_000));
    expect(world.list("ProcessStep")[0].tries).toBe(2);
    await p.hourly(inDays(1));
    expect(p.runs()).toMatchObject([{ state: "stuck", at: "m" }]);
    await p.hourly(inDays(2));
    expect(world.list("ProcessStep")[0].tries).toBe(3);

    state.mailFails = false;
    const { goNow, openRun } =
      await import("@com.synergy/frontend-backend-dashboard/processes/control");
    const { advance } = await engine();
    const runId = String(p.run()._id);
    await world.in("synergie", async () => {
      await goNow(await openRun(runId, PROJECT), new Date());
      await advance(runId);
    });
    expect(p.runs()).toMatchObject([{ state: "done" }]);
    expect(mails.map(({ to }) => to)).toContain("karl@example.com");
  });
});

describe("limits", () => {
  it("the cap of a day lets the rest wait until the next morning", async () => {
    await world.setSwitches({ ...ON, processes: { perDay: 2 } });
    await p.set([ablauf([taskFor("a"), taskFor("b"), taskFor("c")])]);
    await accepted();
    expect(p.runs()).toMatchObject([
      { state: "waiting", waits: "room", at: "c" },
    ]);
    await p.hourly(inDays(1.5));
    expect(p.tasks()).toHaveLength(3);
  });

  it("so many at once, the others queue", async () => {
    await world.setSwitches({ ...ON, processes: { running: 1 } });
    await p.set([ablauf([pauseOf("w", 1), taskFor("a")])]);
    await accepted();
    await accepted("other", { submitId: OTHER_PROJECT });
    expect(p.runs().map(({ state }) => state)).toEqual(["waiting", "queued"]);
    await p.hourly(inDays(2));
    await p.hourly(inDays(3));
    await p.hourly(inDays(6));
    expect(p.runs().map(({ state }) => state)).toEqual(["done", "done"]);
  });

  it("processes and rules set each other off three times at most", async () => {
    const starts = (id: string, other: string) =>
      ablauf(
        [
          taskFor("a", id),
          {
            id: "b",
            kind: "action",
            action: { kind: "startProcess", processId: other },
          },
        ],
        { id, name: id, trigger: { kind: "manual" } }
      );
    await p.set([
      {
        ...starts("p1", "p2"),
        trigger: { kind: "event", event: "offerAccepted" },
      },
      starts("p2", "p3"),
      starts("p3", "p4"),
      ablauf([taskFor("a", "p4")], {
        id: "p4",
        name: "p4",
        trigger: { kind: "manual" },
      }),
    ]);
    await accepted();
    expect(p.tasks()).toEqual(["p1", "p2", "p3"]);
    expect(p.runs().map(({ state }) => state)).toEqual([
      "done",
      "done",
      "stuck",
    ]);
  });

  it("one that changes the step does not set itself off", async () => {
    await p.set([
      ablauf(
        [
          { id: "s", kind: "action", action: { kind: "nextStep" } },
          taskFor("a"),
        ],
        { trigger: { kind: "event", event: "stepChanged" } }
      ),
    ]);
    await p.happens("stepChanged", { stepId: "x", previousStepId: null });
    expect(p.runs()).toMatchObject([{ state: "done" }, { state: "held" }]);
    expect(p.tasks()).toHaveLength(1);
  });
});

describe("versions", () => {
  it("a run goes on with the one it began with", async () => {
    await p.set([ablauf([pauseOf("w", 1), taskFor("a", "Alt")])]);
    await accepted();
    await p.set([
      ablauf([pauseOf("w", 1), taskFor("a", "Neu")], { version: 2 }),
    ]);
    await p.hourly(inDays(2));
    expect(p.tasks()).toEqual(["Alt"]);
    await accepted("b");
    await p.hourly(inDays(4));
    expect(p.tasks()).toEqual(["Alt", "Neu"]);
    expect(p.runs().map(({ version }) => version)).toEqual([1, 2]);
  });

  it("switched off it runs out, deleted it ends", async () => {
    const one = ablauf([pauseOf("w", 1), taskFor("a")]);
    await p.set([one, { ...one, id: "zwei" }]);
    await accepted();
    await p.set([{ ...one, isOn: false }]);
    await p.hourly(inDays(2));
    expect(p.runs()).toMatchObject([
      { processId: "ablauf", state: "done" },
      { processId: "zwei", state: "ended" },
    ]);
  });

  it("while everything is stopped nothing happens, afterwards it goes on", async () => {
    const one = ablauf([pauseOf("w", 1), taskFor("a")]);
    await p.set([one]);
    await accepted();
    await p.set([one], { isPaused: true });
    await p.hourly(inDays(2));
    expect(p.tasks()).toEqual([]);
    await p.set([one]);
    await p.hourly(inDays(2));
    expect(p.tasks()).toEqual(["Aufgabe a"]);
  });
});

describe("by the clock", () => {
  it("each open project once a day, from its hour on", async () => {
    await p.set([
      ablauf([taskFor("a")], {
        trigger: {
          kind: "schedule",
          every: "day",
          weekday: 1,
          each: "project",
        },
      }),
    ]);
    const early = new Date("2027-06-01T04:00:00Z"); // 6 in Vienna
    const morning = new Date("2027-06-01T07:00:00Z");
    expect(await p.hourly(early)).toMatchObject({ started: 0 });
    expect(await p.hourly(morning)).toMatchObject({ started: 2 });
    expect(await p.hourly(morning)).toMatchObject({ started: 0 });
    expect(await p.hourly(new Date("2027-06-02T07:00:00Z"))).toMatchObject({
      started: 2,
    });
  });

  it("not in projects from an import", async () => {
    const one = ablauf([mailTo("a")], {
      trigger: { kind: "schedule", every: "day", weekday: 1, each: "project" },
    });
    await p.set([one]);
    const submits = world.db.of("Submit");
    submits.set(PROJECT, {
      ...submits.get(PROJECT)!,
      importId: "9".repeat(24),
    });
    expect(await p.hourly(new Date("2027-06-01T07:00:00Z"))).toMatchObject({
      started: 1,
    });
    expect(
      world.list("ProcessRun").map(({ submitId }) => String(submitId))
    ).toEqual([OTHER_PROJECT]);
    expect(mails.map(({ to }) => to)).not.toContain("karl@example.com");
  });
});

describe("approvals", () => {
  const { answerAs } = {
    answerAs: async (isYes: boolean) => {
      const { answer, openRun } =
        await import("@com.synergy/frontend-backend-dashboard/processes/control");
      const { advance } = await engine();
      const runId = String(p.run()._id);
      await world.in("synergie", async () => {
        await answer(
          await openRun(runId, PROJECT),
          isYes,
          {
            dbUserId: "0".repeat(23) + "2",
            userId: "clerk_otto",
            isAdmin: false,
          },
          new Date()
        );
        await advance(runId);
      });
    },
  };
  const blocks = [approval("frage", [taskFor("absage")]), taskFor("weiter")];

  it("„Ja“ goes on, „Nein“ ends behind its own blocks", async () => {
    await p.set([ablauf(blocks)]);
    await accepted();
    expect(p.runs()).toMatchObject([{ state: "waiting", waits: "approval" }]);
    await answerAs(true);
    expect(p.tasks()).toEqual(["Aufgabe weiter"]);
    world.db.of("ProcessRun").clear();
    world.db.of("ProcessStep").clear();
    world.db.of("Task").clear();
    await accepted("b");
    await answerAs(false);
    expect(p.tasks()).toEqual(["Aufgabe absage"]);
    expect(p.runs()).toMatchObject([
      { state: "ended", note: "Dem wurde nicht zugestimmt." },
    ]);
  });

  it("nobody in time counts as „Nein“", async () => {
    await p.set([ablauf(blocks)]);
    await accepted();
    await p.hourly(inDays(7));
    expect(p.tasks()).toEqual(["Aufgabe absage"]);
  });
});
