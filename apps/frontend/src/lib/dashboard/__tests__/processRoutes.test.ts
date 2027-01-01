import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  processForService,
  SMALL_PROCESSES,
} from "@com.synergy/frontend-backend-dashboard/processes/shipped";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  mails,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PROJECT,
  type World,
} from "./dailyWorld";
import {
  approval,
  assistant,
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

const API = "../../../app/[locale]/api";
const SETTINGS = `${API}/dashboard/settings`;
const inProject = () => import(`${API}/dashboard/submits/[id]/processes/route`);
const oneRun = () =>
  import(`${API}/dashboard/submits/[id]/processes/[runId]/route`);
const oneCard = () =>
  import(
    `${API}/dashboard/submits/[id]/processes/[runId]/cards/[cardId]/route`
  );
const undo = () =>
  import(`${API}/dashboard/submits/[id]/processes/[runId]/undo/route`);
const setup = () => import(`${SETTINGS}/setup/[part]/route`);
const overview = () => import(`${SETTINGS}/processes/route`);
const log = () => import(`${SETTINGS}/processes/runs/route`);
const hooks = () => import(`${SETTINGS}/processes/hooks/route`);
const trial = () => import(`${SETTINGS}/processes/test/route`);
const endAll = () => import(`${SETTINGS}/processes/[processId]/stop/route`);
const publicHook = () => import(`${API}/ablauf/[token]/route`);

const ON = {
  processes: true,
  processAssistant: true,
  processWebhooks: true,
  stepTasks: true,
  allTasks: true,
} as const;
type Who = Person | [Person, string];
const HANNA: Who = ["hanna", HOLZ];

let world: World;
let p: Processes;
beforeAll(async () => {
  world = await createWorld();
  p = new Processes(world);
  await import("@com.synergy/frontend-backend-dashboard/processes/hourly");
}, 60_000);
beforeEach(async () => {
  vi.stubEnv("UPLOAD_TOKEN_SECRET", "only-for-tests");
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

/** Otto reads everything; here he may also write in Karl's project. */
const ottoWrites = () => {
  const submit = world.get("Submit", PROJECT)!;
  submit.members = [
    ...submit.members,
    { userUid: PEOPLE.otto._id, rights: ["read", "write"] },
  ];
};
const accepted = () => p.happens("offerAccepted", { offerId: "a" });
const runId = () => String(p.run()._id);
const click = async (who: Who, deed: string, runOf = runId(), at = PROJECT) =>
  world.call(
    who,
    await oneRun(),
    { id: at, runId: runOf },
    { body: { do: deed } }
  );
const look = async (who: Who, at = PROJECT) =>
  world.call(who, await inProject(), { id: at });

describe("in a project", () => {
  const MANUAL = ablauf([pauseOf("w", 2), taskFor("a"), taskFor("b")], {
    trigger: { kind: "manual" },
  });

  it("the office sees what is going on, customers, teams and others nothing", async () => {
    await p.set([ablauf([waitFor("w", ["offerDeclined"])])]);
    await accepted();
    const seen = await look("otto");
    expect(seen.status).toBe(200);
    expect(seen.body.data.runs).toMatchObject([
      {
        name: "Ablauf Muster",
        state: "waiting",
        current: { waitsFor: "event" },
        buttons: ["go", "skip", "pause", "stop"],
      },
    ]);
    for (const who of ["karl", "mario", "petra", "fremd", HANNA] as Who[]) {
      const answer = await look(who);
      expect([who, answer.status >= 400, answer.body.data]).toEqual([
        who,
        true,
        undefined,
      ]);
      expect((await click(who, "stop")).status).toBeGreaterThanOrEqual(400);
    }
    expect(p.runs()).toMatchObject([{ state: "waiting" }]);
    const { processes: _, ...rest } = ON;
    await world.setSwitches(rest);
    expect((await look("otto")).status).toBeGreaterThanOrEqual(400);
  });

  it("is started, stopped for a while, skipped and ended by hand", async () => {
    await p.set([MANUAL]);
    // Who only reads sees it and cannot do anything.
    expect((await look("otto")).body.data).toMatchObject({
      mayManage: false,
      startable: [],
    });
    ottoWrites();
    expect((await look("otto")).body.data.startable).toMatchObject([
      { id: "ablauf" },
    ]);
    const start = async (who: Who = "otto") =>
      world.call(
        who,
        await inProject(),
        { id: PROJECT },
        { body: { processId: "ablauf" } }
      );
    expect((await start("karl")).status).toBeGreaterThanOrEqual(400);
    const begun = await start();
    expect(begun.body.data.run).toMatchObject({
      state: "waiting",
      isByHand: true,
    });
    expect((await start()).status).toBe(409);
    expect((await look("otto")).body.data.startable).toEqual([]);

    expect((await click("otto", "pause")).body.data.run.state).toBe("paused");
    await p.hourly(inDays(3));
    expect(p.tasks()).toEqual([]);
    expect((await click("otto", "resume")).body.data.run.state).toBe("waiting");
    const over = await click("otto", "skip");
    expect(over.body.data.run).toMatchObject({ state: "done" });
    expect(p.tasks()).toEqual(["Aufgabe a", "Aufgabe b"]);
    // Two clicks, one answer: the second one comes too late.
    expect((await click("otto", "stop")).status).toBe(409);
    expect((await click("otto", "anything")).status).toBe(400);
    expect(
      world
        .list("AuditLog")
        .filter(({ entityType }) => entityType === "process")
    ).toHaveLength(4);
  });

  it("a run is only opened from its own project and company", async () => {
    await p.set([ablauf([pauseOf("w", 2)])]);
    await accepted();
    expect((await click("olga", "stop", runId(), OTHER_PROJECT)).status).toBe(
      404
    );
    expect((await click("olga", "stop", "nonsense")).status).toBe(404);
    expect((await click(HANNA, "stop", runId(), HOLZ_PROJECT)).status).toBe(
      404
    );
    expect(p.runs()).toMatchObject([{ state: "waiting" }]);
  });

  it("only the person who was asked says yes, or an admin", async () => {
    await p.set([
      ablauf([
        approval("frage", [], { to: "person", personId: PEOPLE.preis._id }),
        taskFor("a"),
      ]),
    ]);
    await accepted();
    ottoWrites();
    expect((await click("otto", "yes")).status).toBe(403);
    // Nor is it skipped.
    expect((await click("olga", "skip")).status).toBe(400);
    expect((await click("olga", "go")).status).toBe(400);
    expect((await click("olga", "yes")).body.data.run.state).toBe("done");
    expect(p.tasks()).toEqual(["Aufgabe a"]);
  });
});

describe("the proposals of the assistant", () => {
  /** As it stands after the assistant was there. */
  const withCards = async (acts: object[]) => {
    await p.set([ablauf([assistant("ki"), taskFor("danach")])]);
    await accepted();
    ottoWrites();
    Object.assign(p.run(), {
      state: "waiting",
      blockId: "ki",
      wait: {
        for: "cards",
        events: [],
        since: new Date(),
        lateAt: inDays(7),
        hit: null,
        byUserId: null,
      },
      dueAt: inDays(7),
      cards: acts.map((act, index) => ({
        id: id(900 + index),
        blockId: "ki",
        act,
        why: "Weil es fehlt.",
        state: "open",
        text: "",
        at: new Date(),
        byUserId: null,
        decidedAt: null,
      })),
    });
    world.put("ProcessStep", {
      runId: p.run()._id,
      blockId: "ki",
      processId: "ablauf",
      submitId: oid(PROJECT),
      kind: "assistant",
      state: "running",
      tries: 1,
      at: new Date(),
      endedAt: null,
      text: "",
      deeds: [],
      cost: 0,
    });
  };
  const WRITE = {
    kind: "write",
    subject: "Ihr Projekt",
    body: "Guten Tag, wir melden uns.",
  };
  const decide = async (who: Who, index: number, body: object) =>
    world.call(
      who,
      await oneCard(),
      { id: PROJECT, runId: runId(), cardId: id(900 + index) },
      { body }
    );

  it("happen after a click, with the words the person has changed", async () => {
    await withCards([
      WRITE,
      { kind: "task", title: "Anrufen", note: "", personId: "", days: 1 },
    ]);
    expect((await decide("karl", 0, { do: "yes" })).status).toBeGreaterThan(
      399
    );
    expect(mails).toEqual([]);
    const first = await decide("otto", 0, {
      do: "yes",
      subject: "Neues zu Ihrem Dach",
      // None of its business.
      to: "fremd@example.com",
      kind: "nextStep",
    });
    expect(first.body.data).toMatchObject({
      result: { ok: true },
      run: { state: "waiting" },
    });
    expect(mails).toMatchObject([
      { to: "karl@example.com", subject: "Neues zu Ihrem Dach" },
    ]);
    // The same click again sends nothing.
    expect((await decide("otto", 0, { do: "yes" })).status).toBe(409);
    expect(mails).toHaveLength(1);
    const second = await decide("otto", 1, { do: "no" });
    expect(second.body.data.run.state).toBe("done");
    expect(p.tasks()).toEqual(["Aufgabe danach"]);
  });

  it("need the right of whoever clicks", async () => {
    await world.setSwitches({ ...ON, offers: true });
    await withCards([{ kind: "offerDraft" }]);
    expect((await decide("otto", 0, { do: "yes" })).status).toBe(403);
    expect(world.list("Offer")).toEqual([]);
    expect((await decide("olga", 0, { do: "yes" })).body.data.result.ok).toBe(
      true
    );
    expect(world.list("Offer")).toMatchObject([
      { number: null, submitId: oid(PROJECT) },
    ]);
  });

  it("what was done is taken back once, if nobody has gone on with it", async () => {
    await withCards([
      { kind: "task", title: "Anrufen", note: "", personId: "", days: 1 },
      { kind: "task", title: "Schreiben", note: "", personId: "", days: 1 },
    ]);
    await decide("otto", 0, { do: "yes" });
    const { body } = await decide("otto", 1, { do: "yes" });
    const step = body.data.run.steps.find(
      ({ blockId }: { blockId: string }) => blockId === "ki"
    );
    expect(step.deeds).toMatchObject([{ mayUndo: true }, { mayUndo: true }]);
    const back = async (who: Who, index: number) =>
      world.call(
        who,
        await undo(),
        { id: PROJECT, runId: runId() },
        { body: { blockId: "ki", key: step.deeds[index].key } }
      );
    expect((await back("karl", 0)).status).toBeGreaterThan(399);
    expect((await back("otto", 0)).status).toBe(200);
    expect((await back("otto", 0)).status).toBe(200);
    world.list("Task").find(({ title }) => title === "Schreiben")!.state =
      "done";
    expect((await back("otto", 1)).status).toBe(409);
    expect(p.tasks()).toEqual(["Schreiben", "Aufgabe danach"]);
  });
});

describe("the settings", () => {
  const save = async (who: Who, processes: object[], version = 0) =>
    world.call(
      who,
      await setup(),
      { part: "processes" },
      {
        method: "PUT",
        body: { value: { isPaused: false, processes }, version },
      }
    );

  it("are for admins; what is incomplete is not switched on", async () => {
    const { service, ...small } = {
      service: processForService({ key: "waermepumpe", name: "Wärmepumpe" }),
      ...SMALL_PROCESSES,
    };
    const shipped = [service, ...Object.values(small)] as object[];
    expect((await save("otto", shipped)).status).toBe(403);
    expect((await save("karl", shipped)).status).toBeGreaterThan(399);
    const stored = await save("olga", shipped);
    expect([stored.status, stored.body.error]).toEqual([200, undefined]);
    const { body } = await world.call("olga", await setup(), {
      part: "processes",
    });
    expect(
      body.data.value.processes.map(({ isOn }: { isOn: boolean }) => isOn)
    ).toEqual(shipped.map(() => false));
    const broken = await save(
      "olga",
      [ablauf([{ ...taskFor("a", ""), id: "a" }])],
      body.data.version
    );
    expect([broken.status, Object.keys(broken.body.fields)]).toEqual([
      400,
      [expect.stringContaining("a")],
    ]);
    // The other company has its own.
    const theirs = await world.call(HANNA, await setup(), {
      part: "processes",
    });
    expect(theirs.body.data.value.processes).toEqual([]);
  });

  it("count and list what has run, and end it", async () => {
    await p.set([ablauf([pauseOf("w", 2)])]);
    await accepted();
    for (const route of [await overview(), await log()]) {
      expect((await world.call("otto", route)).status).toBe(403);
    }
    const { body } = await world.call("olga", await overview());
    expect(body.data.counts).toEqual({
      ablauf: { live: 1, stuck: 0, done: 0 },
    });
    const runs = await world.call(
      "olga",
      await log(),
      {},
      { query: "?filter=live" }
    );
    expect(runs.body.data).toMatchObject({
      hasMore: false,
      runs: [{ project: "Dach Karl – Karl Kunde", state: "waiting" }],
    });
    expect((await world.call(HANNA, await log())).body.data.runs).toEqual([]);
    const ended = await world.call(
      "olga",
      await endAll(),
      { processId: "ablauf" },
      { method: "POST", body: {} }
    );
    expect(ended.body.data.stopped).toBe(1);
    expect(p.runs()).toMatchObject([{ state: "stopped" }]);
  });
});

describe("„Probelauf“", () => {
  const dryRun = async (who: Who, body: object) =>
    world.call(who, await trial(), {}, { body });
  const everything = () =>
    JSON.stringify(
      [
        "Submit",
        "Step",
        "Task",
        "Offer",
        "ProjectRequest",
        "ProcessRun",
        "ProcessStep",
        "Notice",
        "AuditLog",
        "CompanySetup",
      ].map((model) => world.list(model))
    );

  it("says what would happen, and sends and changes nothing", async () => {
    const process = ablauf([
      taskFor("a"),
      mailTo("m", "customer", { confirmed: false }),
      approval("frage", [taskFor("nein")]),
      waitFor("w", ["offerAccepted"], 3, [taskFor("spaet")]),
      { id: "s", kind: "action", action: { kind: "nextStep" } },
      assistant("ki", { allowed: ["tasks"] }),
    ]);
    const before = everything();
    expect((await dryRun("otto", { process, submitId: PROJECT })).status).toBe(
      403
    );
    const { status, body } = await dryRun("olga", {
      process,
      submitId: PROJECT,
      choices: {},
    });
    expect(status).toBe(200);
    expect(body.data.lines.map(({ blockId }: any) => blockId)).toEqual([
      "a",
      "m",
      "frage",
      "w",
      "s",
      "ki",
    ]);
    expect(JSON.stringify(body.data.lines[1])).toContain("Karl Kunde");
    const other = await dryRun("olga", {
      process,
      submitId: PROJECT,
      choices: { frage: "no" },
    });
    expect(other.body.data.lines.map(({ blockId }: any) => blockId)).toEqual([
      "a",
      "m",
      "frage",
      "nein",
    ]);
    const example = await dryRun("olga", { process, submitId: null });
    expect(example.status).toBe(200);
    expect(everything()).toBe(before);
    expect(mails).toEqual([]);
    // A project of another company is not there.
    expect(
      (await dryRun("olga", { process, submitId: HOLZ_PROJECT })).status
    ).toBe(404);
  });
});

describe("other programs", () => {
  const HOOKED = ablauf([taskFor("a")], {
    trigger: { kind: "webhook", each: "project" },
    inputs: [{ key: "zaehler", name: "Zähler", from: "zaehler.nummer" }],
  });
  const change = async (
    who: Who,
    body: object = { kind: "in", processId: "ablauf" },
    method = "POST"
  ) => world.call(who, await hooks(), {}, { method, body });
  const send = async (
    address: string,
    body: string,
    headers: Record<string, string>
  ) => {
    const token = address.split("/").pop()!;
    const response = await (
      await publicHook()
    ).POST(
      new NextRequest(address, { method: "POST", headers, body }) as never,
      { params: { token } } as never
    );
    return { status: response.status, body: await response.json() };
  };
  const message = (more: object = {}) =>
    JSON.stringify({ projekt: PROJECT, zaehler: { nummer: 77 }, ...more });
  const sign = (secret: string, body: string, at = Date.now()) => {
    const t = Math.floor(at / 1000);
    const v1 = createHmac("sha256", secret)
      .update(`${t}.${body}`)
      .digest("hex");
    return { "x-ablauf-signatur": `t=${t},v1=${v1}` };
  };
  const connect = async () => {
    const { status, body } = await change("olga");
    expect(status).toBe(200);
    return body.data as { address: string; secret: string };
  };
  beforeEach(() => p.set([HOOKED]));

  it("get an address and a key from an admin, shown once", async () => {
    expect((await change("otto")).status).toBe(403);
    const { address, secret } = await connect();
    expect(address).toMatch(/\/at-AT\/api\/ablauf\/[\w-]{20,}$/);
    // Nothing of it stands in the database or is shown again.
    const stored = JSON.stringify(world.list("ProcessHook"));
    const shown = JSON.stringify(
      (await world.call("olga", await overview())).body
    );
    for (const text of [stored, shown]) {
      expect(text).not.toContain(secret);
      expect(text).not.toContain(address.split("/").pop());
    }
    expect(JSON.stringify(world.list("AuditLog"))).not.toContain(secret);
  });

  it("start the process with the key or a signature, each message once", async () => {
    const { address, secret } = await connect();
    const body = message();
    const key = { "x-ablauf-schluessel": secret, "x-ablauf-kennung": "1" };
    expect(await send(address, body, key)).toMatchObject({
      status: 202,
      body: { gestartet: true },
    });
    expect(await send(address, body, key)).toMatchObject({
      body: { gestartet: false },
    });
    const signed = sign(secret, body);
    await send(address, body, signed);
    await send(address, body, signed);
    expect(p.tasks()).toHaveLength(2);
    expect(p.run().facts.inputs).toEqual({ zaehler: "77" });
  });

  it("are refused without them, too late, too large or for another project", async () => {
    const { address, secret } = await connect();
    const body = message();
    const key = { "x-ablauf-schluessel": secret };
    const all = [
      await send(address, body, {}),
      await send(address, body, { "x-ablauf-schluessel": `${secret}x` }),
      await send(address, message({ x: 1 }), sign(secret, body)),
      await send(address, body, sign(secret, body, Date.now() - 600_000)),
      // Whoever signs wrongly is not let in by the key.
      await send(address, body, { ...key, "x-ablauf-signatur": "t=1,v1=0" }),
    ];
    expect(all.map(({ status }) => status)).toEqual(all.map(() => 401));
    expect(
      await send(address, message({ text: "x".repeat(70_000) }), key)
    ).toMatchObject({ status: 413 });
    expect(await send(address, "{", key)).toMatchObject({ status: 400 });
    for (const projekt of [HOLZ_PROJECT, id(999), "nonsense", { $ne: 1 }]) {
      expect(await send(address, message({ projekt }), key)).toMatchObject({
        status: 422,
      });
    }
    expect(await send(`${address}x`, body, key)).toMatchObject({ status: 404 });
    expect(p.runs()).toEqual([]);
  });

  it("nobody tries out many keys", async () => {
    const { address } = await connect();
    const from = { "x-real-ip": "203.0.113.7", "x-ablauf-schluessel": "no" };
    expect((await send(address, "{}", from)).status).toBe(401);
    for (const counter of world.list("RateLimitCounter")) counter.count = 100_000;
    expect((await send(address, "{}", from)).status).toBe(429);
  });

  it("a new key, a deleted process and the switch end the old one", async () => {
    const old = await connect();
    const key = ({ secret }: { secret: string }) => ({
      "x-ablauf-schluessel": secret,
    });
    const fresh = await connect();
    expect((await send(old.address, message(), key(old))).status).toBe(404);
    expect((await send(fresh.address, message(), key(old))).status).toBe(401);
    const { processWebhooks: _, ...rest } = ON;
    await world.setSwitches(rest);
    expect((await send(fresh.address, message(), key(fresh))).status).toBe(404);
    await world.setSwitches(ON);
    expect((await send(fresh.address, message(), key(fresh))).status).toBe(202);
    await change("olga", { kind: "in", processId: "ablauf" }, "DELETE");
    expect((await send(fresh.address, message(), key(fresh))).status).toBe(404);
  });

  it("are told with a signature, never at an internal address", async () => {
    const { body } = await change("olga", { kind: "out" });
    const { secret } = body.data;
    const toOther = (url: string) => ({
      id: "web",
      kind: "action",
      action: { kind: "webhook", url, fields: ["customer.name"] },
    });
    const posted: { url: string; body: string; headers: any }[] = [];
    let status = 500;
    const post = async (url: string, text: string, headers: any) => {
      posted.push({ url, body: text, headers });
      return status;
    };
    await p.set([ablauf([toOther("https://example.com/hier")])]);
    await accepted();
    expect(posted).toEqual([]);
    await p.hourly(new Date(Date.now() + 1_000), { post });
    expect(p.runs()).toMatchObject([{ state: "waiting", waits: "retry" }]);
    status = 200;
    await p.hourly(inDays(1), { post });
    expect(p.runs()).toMatchObject([{ state: "done" }]);
    const [first, second] = posted;
    expect(JSON.parse(second.body)).toMatchObject({
      projekt: PROJECT,
      felder: { "customer.name": "Karl Kunde" },
    });
    // Only what is ticked.
    expect(second.body).not.toContain("karl@example.com");
    expect(second.headers["x-ablauf-kennung"]).toBe(
      first.headers["x-ablauf-kennung"]
    );
    const [, t, v1] = /t=(\d+),v1=(\w+)/.exec(
      second.headers["x-ablauf-signatur"]
    )!;
    expect(
      createHmac("sha256", secret).update(`${t}.${second.body}`).digest("hex")
    ).toBe(v1);
  });

  it("an address inside is refused, also if only its name leads there", async () => {
    const { postPublic, AddressRefused } =
      await import("@com.synergy/frontend-backend-dashboard/platform/publicAddress");
    for (const url of [
      "https://127.0.0.1/x",
      "https://[::1]/x",
      "https://169.254.169.254/latest/meta-data",
      "https://10.0.0.5/",
      "http://example.com/",
    ]) {
      await expect(postPublic(url, "{}", {})).rejects.toThrow(AddressRefused);
    }
  });
});

describe("when a project is deleted", () => {
  it("everything of its processes goes with it", async () => {
    await p.set([ablauf([taskFor("a"), pauseOf("w", 2)])]);
    await accepted();
    await p.happens(
      "offerAccepted",
      { offerId: "b" },
      { submitId: OTHER_PROJECT }
    );
    const { deleteSubmitWithBookings } =
      await import("@com.synergy/frontend-backend-dashboard/scheduling/booking");
    await world.in("synergie", () => deleteSubmitWithBookings(PROJECT));
    for (const model of ["ProcessRun", "ProcessStep"]) {
      expect(
        world.list(model).map(({ submitId }) => String(submitId))
      ).not.toContain(PROJECT);
      expect(world.list(model).length).toBeGreaterThan(0);
    }
  });
});
