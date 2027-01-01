import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: vi.fn() }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
const { state, mails } = vi.hoisted(() => ({
  state: {
    off: new Set<string>(),
    perHour: 50,
    rules: [] as unknown[],
    fields: [] as unknown[],
  },
  mails: [] as { to: string; subject: string; text: string }[],
}));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async (key: string) => !state.off.has(key),
  featureConfig: async () => ({ hour: 8, perHour: state.perHour }),
  readFeatures: async () => ({
    automations: {
      active: !state.off.has("automations"),
      config: { hour: 8, perHour: state.perHour },
    },
  }),
}));
vi.mock("../setupStore", () => ({
  loadSetup: async (part: string) =>
    part === "automations"
      ? { rules: state.rules }
      : part === "customFields"
        ? { fields: state.fields }
        : { roles: [], texts: {} },
}));
vi.mock("../../helper/api/email/sendDashboardMail", () => ({
  sendDashboardMail: async (to: string, mail: object) => {
    mails.push({ to, ...mail } as (typeof mails)[number]);
  },
  sendDashboardMailEach: async (to: string[], mail: object) => {
    for (const one of to) {
      mails.push({ to: one, ...mail } as (typeof mails)[number]);
    }
    return { sent: to, failed: [] };
  },
}));

import { Types } from "mongoose";
import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AuditLog from "../../db/models/auditLog";
import AutomationRun from "../../db/models/automationRun";
import CompanySettings from "../../db/models/companySettings";
import GuestAssignment from "../../db/models/guestAssignment";
import CustomValues from "../../db/models/customValues";
import OfferModel from "../../db/models/offer";
import ProjectClosing from "../../db/models/projectClosing";
import ProjectRequest from "../../db/models/projectRequest";
import Step from "../../db/models/step";
import Submit from "../../db/models/submit";
import User from "../../db/models/user";
import { emitEvent } from "../../platform/events";
import { runAutomations, runTimedRules } from "../runAutomations";
import { listRuns } from "../ruleRuns";
import type { Rule } from "../rules";
import { tryRule } from "../tryRule";

const db = useMemoryDb([
  GuestAssignment,
  AuditLog,
  AutomationRun,
  CompanySettings,
  CustomValues,
  OfferModel,
  ProjectClosing,
  ProjectRequest,
  Step,
  Submit,
  User,
]);
const oid = (n: number) => new Types.ObjectId(String(n).padStart(24, "0"));
const PROJECT = String(oid(1));
const [FIRST, SECOND, THIRD] = [oid(11), oid(12), oid(13)];
const ANNA = String(oid(21));
const FREMD = String(oid(22));
const NOW = new Date("2027-03-01T09:00:00Z");

const rule = (changes: Partial<Rule> = {}): Rule => ({
  id: "regel",
  name: "Regel",
  isOn: true,
  trigger: { kind: "event", event: "offerAccepted" },
  conditions: [],
  actions: [
    { kind: "task", title: "Anrufen: {{kunde.name}}", needsPhoto: false },
  ],
  since: "2027-02-01T08:00:00Z",
  ...changes,
});
const accepted = (offerId = "a") =>
  emitEvent("offerAccepted", { submitId: PROJECT, byUserId: null, offerId });
const step = () =>
  db.all(Step).find(({ _id }) => String(_id) === String(FIRST));
const project = () => db.all(Submit)[0];
const runs = () =>
  db.all(AutomationRun).map(({ ruleId, state: is, results, note }) => ({
    ruleId,
    is,
    text: results.map(({ text }: { text: string }) => text).join(" ") || note,
  }));

beforeEach(async () => {
  db.clear();
  state.off.clear();
  // Tested with its own routes (noticeRoutes.test.ts).
  state.off.add("notificationCenter");
  // Another receiver of the same events.
  state.off.add("customerProgress");
  state.off.add("processes");
  state.perHour = 50;
  state.rules = [];
  state.fields = [];
  mails.length = 0;
  await Submit.collection.insertOne({
    _id: new Types.ObjectId(PROJECT),
    tenantId: "synergie",
    title: "Dach",
    data: {},
    manual: { name: "Eva Muster" },
    emailAddress: "eva@example.com",
    members: [],
    currentStepId: FIRST,
    createdAt: new Date("2027-02-20T10:00:00Z"),
  });
  const steps = [FIRST, SECOND, THIRD];
  for (let order = 0; order < steps.length; order++) {
    await Step.collection.insertOne({
      _id: steps[order],
      tenantId: "synergie",
      submitId: new Types.ObjectId(PROJECT),
      title: `Schritt ${order + 1}`,
      order,
      tasks: [],
    });
  }
  await User.collection.insertOne({
    _id: new Types.ObjectId(ANNA),
    emailAddress: "anna@example.com",
    accessRights: ["all:submits"],
    createdAt: new Date(),
  });
  await User.collection.insertOne({
    _id: new Types.ObjectId(FREMD),
    emailAddress: "fremd@example.com",
    accessRights: [],
    montageTeamId: null,
    createdAt: new Date(),
  });
});

describe("when something happens", () => {
  it("the rules for it run, each once per occasion", async () => {
    state.rules = [rule(), rule({ id: "aus", isOn: false })];
    await accepted();
    await accepted();
    expect(step()?.tasks).toHaveLength(1);
    expect(step()?.tasks[0]).toMatchObject({ done: false, order: 1 });
    expect(runs()).toEqual([
      { ruleId: "regel", is: "done", text: "Aufgabe angelegt." },
    ]);
    await accepted("another");
    expect(step()?.tasks).toHaveLength(2);
  });

  it("nothing runs while the function is off or a condition fails", async () => {
    state.rules = [rule()];
    state.off.add("automations");
    await accepted();
    state.off.delete("automations");
    state.rules = [
      rule({ conditions: [{ kind: "step", is: true, title: "Schritt 2" }] }),
    ];
    await accepted();
    expect(runs()).toEqual([]);
  });

  it("writes to customers and to people of the company only", async () => {
    const mail = {
      kind: "mail" as const,
      personId: "",
      subject: "Neues zu {{projekt.name}}",
      body: "Hallo {{kunde.name}},\n\nes geht weiter.",
      confirmed: true,
    };
    state.rules = [
      rule({
        actions: [
          { ...mail, to: "customer" },
          { ...mail, to: "person", personId: FREMD },
          {
            kind: "notify",
            to: "person",
            personId: ANNA,
            text: "Schau: {{schritt.name}}",
          },
        ],
      }),
    ];
    await accepted();
    expect(mails.map(({ to }) => to)).toEqual([
      "eva@example.com",
      "anna@example.com",
    ]);
    expect(mails[0].text).toContain("es geht weiter.");
    expect(mails[1].subject).toBe("Schau: Schritt 1");
    expect(runs()[0]).toMatchObject({
      is: "failed",
      text: expect.stringContaining("gehört nicht mehr zur Firma"),
    });
    // The list of the runs names nobody.
    expect(JSON.stringify(runs())).not.toContain("example.com");
  });

  it("adds people of the company, with the rights of a participant", async () => {
    state.rules = [
      rule({
        actions: [
          { kind: "addPerson", personId: ANNA },
          { kind: "addPerson", personId: FREMD },
        ],
      }),
    ];
    await accepted();
    expect(
      project().members.map((member: Record<string, unknown>) => [
        member.userUid,
        member.rights,
      ])
    ).toEqual([[ANNA, ["read", "write"]]]);
    const [entry] = db.all(AuditLog);
    expect(entry.actor.userId).toBe("rule:regel");
  });

  it("asks for something once, and never a customer without a yes", async () => {
    const ask = {
      kind: "request" as const,
      what: "photo" as const,
      to: "customer" as const,
      title: "Foto vom Zählerkasten",
      hint: "Die Tür offen.",
      days: 7,
      isRequired: true,
      confirmed: true,
    };
    state.rules = [rule({ actions: [{ ...ask, confirmed: false }] })];
    await accepted();
    expect(db.all(ProjectRequest)).toEqual([]);
    expect(runs()[0].is).toBe("failed");

    state.rules = [rule({ actions: [ask] })];
    await accepted("b");
    await accepted("c");
    expect(db.all(ProjectRequest)).toMatchObject([
      { title: ask.title, hint: ask.hint, origin: "rule", state: "open" },
    ]);
    expect(mails.map(({ to }) => to)).toEqual(["eva@example.com"]);

    state.off.add("customerRequests");
    state.rules = [rule({ actions: [{ ...ask, title: "Rechnung" }] })];
    await accepted("d");
    expect(db.all(ProjectRequest)).toHaveLength(1);
  });

  it("sets an own field to what fits it", async () => {
    state.fields = [
      {
        id: "dach",
        target: "project",
        type: "choice",
        label: "Dach",
        options: [{ id: "flach", label: "Flachdach", isRetired: false }],
        seenBy: [],
        changedBy: [],
      },
    ];
    state.rules = [
      rule({
        actions: [
          { kind: "setField", fieldId: "dach", value: "flach" },
          { kind: "setField", fieldId: "dach", value: "rund" },
        ],
      }),
    ];
    await accepted();
    expect(db.all(CustomValues)[0].values).toEqual({ dach: "flach" });
    expect(runs()[0].text).toContain("passt nicht mehr");
  });
});

describe("rules that set each other off", () => {
  const onStep = (id: string) =>
    rule({
      id,
      trigger: { kind: "event", event: "stepChanged" },
      actions: [{ kind: "nextStep" }],
    });

  it("a rule never sets itself off", async () => {
    state.rules = [rule({ actions: [{ kind: "nextStep" }] }), onStep("weiter")];
    await accepted();
    // One step by the first rule, one by the second, then it is over.
    expect(String(project().currentStepId)).toBe(String(THIRD));
    expect(runs().map(({ ruleId, is }) => [ruleId, is])).toEqual([
      ["regel", "done"],
      ["weiter", "done"],
      ["weiter", "held"],
    ]);
  });

  it("the fourth in a row does not run", async () => {
    for (let n = 4; n < 10; n++) {
      await Step.collection.insertOne({
        _id: oid(10 + n),
        tenantId: "synergie",
        submitId: new Types.ObjectId(PROJECT),
        title: `Schritt ${n}`,
        order: n,
        tasks: [],
      });
    }
    const at = (n: number) => [
      { kind: "step" as const, is: true, title: `Schritt ${n}` },
    ];
    state.rules = [
      rule({ id: "r1", actions: [{ kind: "nextStep" }] }),
      { ...onStep("r2"), conditions: at(2) },
      { ...onStep("r3"), conditions: at(3) },
      { ...onStep("r4"), conditions: at(4) },
    ];
    await accepted();
    expect(runs().map(({ ruleId, is }) => [ruleId, is])).toEqual([
      ["r1", "done"],
      ["r2", "done"],
      ["r3", "done"],
      ["r4", "held"],
    ]);
  });

  it("there is a cap per hour", async () => {
    state.perHour = 1;
    state.rules = [rule()];
    await accepted("a");
    await accepted("b");
    expect(runs().map(({ is }) => is)).toEqual(["done", "held"]);
    expect(step()?.tasks).toHaveLength(1);
  });
});

describe("rules that wait", () => {
  const offerSent = (at: string, n = 31) =>
    OfferModel.collection.insertOne({
      _id: oid(n),
      tenantId: "synergie",
      submitId: new Types.ObjectId(PROJECT),
      seriesId: oid(n),
      release: { state: "sent", version: 1, sent: { at: new Date(at) } },
      content: { lines: [], tax: { rate: 20 } },
      answer: null,
      createdAt: new Date(at),
    });
  const after5 = (changes: Partial<Rule> = {}) =>
    rule({
      trigger: { kind: "after", event: "offerSent", days: 5 },
      ...changes,
    });

  it("run on the day, from the hour on, once", async () => {
    await offerSent("2027-02-24T15:00:00Z");
    state.rules = [after5()];
    // 7 o'clock in Austria is too early.
    expect((await runTimedRules(new Date("2027-03-01T06:00:00Z"))).ran).toBe(0);
    expect((await runTimedRules(NOW)).ran).toBe(1);
    expect((await runTimedRules(NOW)).ran).toBe(0);
    expect(step()?.tasks).toHaveLength(1);
  });

  it("not for what is due before the rule was there", async () => {
    await offerSent("2027-02-24T15:00:00Z");
    state.rules = [after5({ since: "2027-03-02T08:00:00Z" })];
    expect((await runTimedRules(NOW)).ran).toBe(0);
    // Nor for what is long gone.
    state.rules = [after5()];
    expect((await runTimedRules(new Date("2027-03-10T09:00:00Z"))).ran).toBe(0);
  });

  it("a condition that no longer holds keeps it from running", async () => {
    await offerSent("2027-02-24T15:00:00Z");
    await OfferModel.collection.updateOne(
      { _id: oid(31) },
      { $set: { answer: { accepted: true, at: new Date() } } }
    );
    state.rules = [
      after5({ conditions: [{ kind: "offerAnswered", is: false }] }),
    ];
    expect((await runTimedRules(NOW)).ran).toBe(0);
  });

  it("every Monday for each open project, or once for the office", async () => {
    const note = {
      kind: "notify" as const,
      to: "person" as const,
      personId: ANNA,
      text: "Montag",
    };
    state.rules = [
      rule({
        id: "projekte",
        trigger: { kind: "weekly", weekday: 1, each: "project" },
        actions: [note],
      }),
      rule({
        id: "firma",
        trigger: { kind: "weekly", weekday: 1, each: "company" },
        actions: [note],
      }),
      rule({
        id: "dienstag",
        trigger: { kind: "weekly", weekday: 2, each: "company" },
        actions: [note],
      }),
    ];
    expect((await runTimedRules(NOW)).ran).toBe(2);
    await runTimedRules(new Date("2027-03-01T10:00:00Z"));
    expect(mails).toHaveLength(2);
  });

  it("projects from an import only by what somebody does in them later", async () => {
    const importId = oid(99);
    await Submit.collection.updateOne(
      { _id: new Types.ObjectId(PROJECT) },
      { $set: { importId } }
    );
    state.rules = [
      rule({
        id: "montag",
        trigger: { kind: "weekly", weekday: 1, each: "project" },
      }),
      rule({
        id: "neu",
        trigger: { kind: "after", event: "submitCreated", days: 9 },
      }),
      after5({ id: "angebot" }),
    ];
    expect((await runTimedRules(NOW)).ran).toBe(0);
    expect(await tryRule(state.rules[0] as Rule, NOW)).toMatchObject({
      count: 0,
    });
    // As everywhere: this offer was sent from here.
    await offerSent("2027-02-24T15:00:00Z");
    await runTimedRules(NOW);
    expect(runs().map(({ ruleId }) => ruleId)).toEqual(["angebot"]);

    // The same project without the import has all of them.
    await Submit.collection.updateOne(
      { _id: new Types.ObjectId(PROJECT) },
      { $unset: { importId: "" } }
    );
    expect((await runTimedRules(NOW)).ran).toBe(2);
  });

  it("the cap leaves the rest for the next hour", async () => {
    await offerSent("2027-02-24T15:00:00Z", 31);
    await offerSent("2027-02-24T16:00:00Z", 32);
    state.perHour = 1;
    state.rules = [after5()];
    expect(await runTimedRules(NOW)).toMatchObject({ ran: 1, isCut: true });
    expect(await runTimedRules(new Date("2027-03-01T10:30:00Z"))).toMatchObject(
      { ran: 1, isCut: false }
    );
  });

  it("trying one out counts and changes nothing", async () => {
    await offerSent("2027-02-10T15:00:00Z", 31);
    await offerSent("2027-02-20T15:00:00Z", 32);
    // Its five days are not over yet.
    await offerSent("2027-02-27T15:00:00Z", 33);
    const answer = await tryRule(after5(), NOW);
    expect(answer).toMatchObject({ count: 2, days: 30, isCut: false });
    expect(answer.examples[0]).toMatchObject({
      submitId: PROJECT,
      day: "2027-02-25",
    });
    expect(
      (
        await tryRule(
          after5({ conditions: [{ kind: "power", op: "min", value: 5 }] }),
          NOW
        )
      ).count
    ).toBe(0);
    expect(runs()).toEqual([]);
    expect(step()?.tasks).toEqual([]);
  });
});

it("the list of runs names the project and says what was cut off", async () => {
  state.rules = [rule()];
  await accepted();
  await AutomationRun.create({
    ruleId: "regel",
    occasion: "x",
    submitId: null,
    at: new Date(Date.now() - 60 * 60 * 1000),
    state: "running",
  });
  const list = await listRuns("regel");
  expect(list.map(({ state: is, project: name }) => [is, name])).toEqual([
    ["done", expect.stringContaining("Dach")],
    ["failed", ""],
  ]);
  expect(await listRuns("andere")).toEqual([]);
});

it("an event about a project that is gone sets off nothing", async () => {
  state.rules = [rule()];
  await runAutomations({
    name: "offerAccepted",
    companyId: "synergie",
    at: new Date(),
    submitId: String(new Types.ObjectId()),
    byUserId: null,
    offerId: "a",
  });
  expect(runs()).toEqual([]);
});
