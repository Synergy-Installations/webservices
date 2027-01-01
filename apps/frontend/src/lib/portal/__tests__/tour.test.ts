import { Types } from "mongoose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { ProposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  all,
  as,
  asMember,
  call,
  DACH,
  get,
  HOLZ,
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
  tour: await import("../../../app/[locale]/api/dashboard/tour/route"),
  people: await import("../../../app/[locale]/api/dashboard/tour/people/route"),
  sample: await import("../../../app/[locale]/api/dashboard/tour/sample/route"),
  setup:
    await import("../../../app/[locale]/api/dashboard/settings/setup/[part]/route"),
  start:
    await import("../../../app/[locale]/api/dashboard/company-start/route"),
  assistant:
    await import("../../../app/[locale]/api/dashboard/assistant/route"),
  decision:
    await import("../../../app/[locale]/api/dashboard/assistant/decision/route"),
  requests:
    await import("../../../app/[locale]/api/dashboard/submits/[id]/requests/route"),
  step: await import("../../../app/[locale]/api/dashboard/submits/[id]/steps/[stepId]/route"),
  tasks: await import("../../../app/[locale]/api/dashboard/tasks/route"),
  bookings:
    await import("../../../app/[locale]/api/dashboard/montage/bookings/schedule/route"),
  unread:
    await import("../../../app/[locale]/api/dashboard/messages/unread/route"),
});
let route: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  await openWorld();
  route = await load();
}, 120_000);

/** Everything a tour can be about. */
const ALL_ON = {
  tour: {},
  dashboardAssistant: {},
  customerRequests: {},
  processes: {},
  services: {},
  dataImport: {},
  stepTasks: {},
  allTasks: {},
  unreadMessages: {},
  notificationCenter: {},
};
beforeEach(async () => {
  await resetWorld();
  await switchOn(DACH, ALL_ON);
  await switchOn(HOLZ, ALL_ON);
});

const ask = (who: Person, company: string, body?: object) => {
  as(who);
  return call(
    route.tour,
    {},
    { company, ...(body ? { body, method: "PATCH" } : {}) }
  );
};
const tourOf = async (who: Person, company: string, body?: object) => {
  const answer = await ask(who, company, body);
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body.data;
};
const samples = (company: string) =>
  all("Submit").filter(
    ({ tenantId, isSample }) => tenantId === company && isSample
  );
/** Passes over everything that is left. */
const toTheEnd = async (who: Person, company: string) => {
  let tour = await tourOf(who, company, { do: "start" });
  for (let n = 0; n < 60 && tour.state.status === "running"; n += 1) {
    const { chapter, step } = tour.state;
    tour = await tourOf(who, company, { do: "next", chapter, step });
  }
  return tour;
};

describe("the „Rundgang“ of a person", () => {
  it("is not there without its switch or without signing in", async () => {
    await switchOn(DACH, {});
    expect((await ask("dora", DACH)).status).toBe(404);
    as(null);
    expect((await call(route.tour)).status).toBe(401);
  });

  it("is offered once, and makes the sample only when it begins", async () => {
    const before = await tourOf("dora", DACH);
    expect(before).toMatchObject({
      viewer: { kind: "admin", hasAssistant: true },
      project: null,
      isDue: true,
      questionsLeft: 5,
    });
    expect(samples(DACH)).toEqual([]);
    const keys = before.chapters.map(({ key }: any) => key);
    expect(keys).toEqual(
      expect.arrayContaining(["requests", "services", "processes", "import"])
    );
    expect(keys).not.toContain("offers");

    const tour = await tourOf("dora", DACH, { do: "start" });
    const [sample] = samples(DACH);
    expect(tour).toMatchObject({
      project: { id: String(sample._id), isSample: true },
      state: { status: "running", chapter: "overview", step: "project" },
      isDue: false,
    });
    expect(tour.project.stepId).toBe(String(sample.currentStepId));
    expect(tour.chapters[0].steps).toContain("task");
    // The same on another device.
    expect((await tourOf("dora", DACH)).state).toEqual(tour.state);
    expect(mails).toEqual([]);
  });

  it("lets a colleague into the same sample, each with their own progress", async () => {
    joinCompany(DACH, "karl", ["all:submits", "submit:*"]);
    const { project } = await tourOf("dora", DACH, { do: "start" });
    const own = await tourOf("karl", DACH);
    expect(own.viewer.kind).toBe("office");
    expect(own.isDue).toBe(true);
    const started = await tourOf("karl", DACH, { do: "start" });
    expect(started.project.id).toBe(project.id);
    expect(samples(DACH)).toHaveLength(1);
    const people = (doc: any) =>
      doc.members.map(({ userUid }: any) => String(userUid)).sort();
    expect(people(get("Submit", project.id))).toEqual(
      [PEOPLE.dora, PEOPLE.karl].sort()
    );
    for (const step of all("Step")) {
      expect(people(step)).toContain(PEOPLE.karl);
    }
    // Twice is once.
    await tourOf("karl", DACH, { do: "resume" });
    expect(get("Submit", project.id)!.members).toHaveLength(2);
  });

  it("also works at SYNERGIE, and the sample goes with one click", async () => {
    await switchOn(OPERATOR, { companies: {}, tour: {} });
    const { project } = await tourOf("olga", OPERATOR, { do: "start" });
    expect(project.isSample).toBe(true);
    // „So geht’s los“ is still nothing for SYNERGIE.
    expect((await call(route.start)).status).toBe(404);
    const gone = await call(route.start, {}, { method: "DELETE" });
    expect(gone.status).toBe(200);
    expect(samples(OPERATOR)).toEqual([]);
    expect((await tourOf("olga", OPERATOR)).project).toBeNull();
  });

  it("shows a Monteur and a customer their own project, and makes none", async () => {
    expect(await tourOf("dirk", DACH)).toMatchObject({
      viewer: { kind: "crew" },
      project: null,
      questionsLeft: 0,
    });
    get("Submit", PROJECTS.dach)!.members = [asMember("dirk", ["read"])];
    const crew = await tourOf("dirk", DACH, { do: "start" });
    expect(crew.project).toEqual({
      id: PROJECTS.dach,
      stepId: null,
      isSample: false,
    });
    // A customer comes over SYNERGIE and sees what they have elsewhere.
    await switchOn(OPERATOR, { companies: {}, tour: {} });
    const customer = await tourOf("kira", OPERATOR, { do: "start" });
    expect(customer.viewer.kind).toBe("customer");
    expect(customer.project.id).toBe(PROJECTS.holz);
    expect(all("Submit").filter(({ isSample }) => isSample)).toEqual([]);
  });

  it("takes no ids and no state from outside", async () => {
    for (const body of [
      { do: "finish" },
      { do: "next", chapter: "overview", step: { $ne: 1 } },
      { state: { status: "finished" } },
    ]) {
      expect((await ask("dora", DACH, body)).status).toBe(400);
    }
    const tour = await tourOf("dora", DACH, {
      do: "start",
      userId: PEOPLE.zita,
      project: PROJECTS.holz,
    });
    expect(tour.project.id).not.toBe(PROJECTS.holz);
    expect(all("PersonalSetup").map(({ userId }) => String(userId))).toEqual([
      PEOPLE.dora,
    ]);
    // A chapter that is not theirs does not begin.
    await tourOf("dirk", DACH, { do: "chapter", chapter: "processes" });
    expect((await tourOf("dirk", DACH)).state.status).toBe("new");
  });

  it("offers a chapter by itself when a function is switched on later", async () => {
    const { processes: _, ...without } = ALL_ON;
    await switchOn(DACH, without);
    expect((await toTheEnd("dora", DACH)).state).toMatchObject({
      status: "finished",
      wasFinished: true,
    });
    expect((await tourOf("dora", DACH)).news).toEqual([]);
    await switchOn(DACH, ALL_ON);
    expect((await tourOf("dora", DACH)).news).toEqual(["processes"]);
    const no = await tourOf("dora", DACH, { do: "skip" });
    expect(no).toMatchObject({ news: [], state: { status: "finished" } });
  });
});

describe("for the company", () => {
  const people = async (who: Person) => {
    as(who);
    return call(route.people, {}, { company: DACH });
  };

  it("admins see who is through, and nothing more", async () => {
    get("Submit", PROJECTS.dach)!.members = [asMember("dirk", ["read"])];
    await toTheEnd("dirk", DACH);
    await tourOf("dora", DACH, { do: "start" });
    const { status, body } = await people("dora");
    expect(status).toBe(200);
    const list = body.data.people;
    expect(list).toHaveLength(3);
    for (const entry of list) {
      expect(Object.keys(entry).sort()).toEqual(["_id", "isDone", "name"]);
    }
    expect(
      list.filter(({ isDone }: any) => isDone).map(({ _id }: any) => _id)
    ).toEqual([PEOPLE.dirk]);
    expect((await people("dirk")).status).toBe(403);
    await switchOn(DACH, { ...ALL_ON, tour: { showWho: false } });
    expect((await people("dora")).body.data).toEqual({ people: null });
  });

  it("has a word of welcome and hides chapters", async () => {
    as("dora");
    const saved = await call(
      route.setup,
      { part: "tour" },
      {
        company: DACH,
        method: "PUT",
        body: {
          value: { welcome: "Schön, dass Sie da sind!", hidden: ["limits"] },
          version: 0,
        },
      }
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const tour = await tourOf("dirk", DACH);
    expect(tour.welcome).toBe("Schön, dass Sie da sind!");
    expect(tour.chapters.map(({ key }: any) => key)).not.toContain("limits");
    // Another company has its own.
    expect((await tourOf("hanna", HOLZ)).welcome).toBe("");
  });

  it("the office puts the sample back, others do not", async () => {
    const { project } = await tourOf("dora", DACH, { do: "start" });
    const reset = async (who: Person) => {
      as(who);
      return call(
        route.sample,
        {},
        { company: DACH, body: { id: PROJECTS.dach } }
      );
    };
    expect((await reset("dirk")).status).toBe(403);
    const { status, body } = await reset("dora");
    expect(status).toBe(200);
    expect(body.data.project.id).not.toBe(project.id);
    expect(samples(DACH)).toHaveLength(1);
    expect(get("Submit", project.id)).toBeUndefined();
    expect(get("Submit", PROJECTS.dach)).toBeDefined();
    // Where they are stays.
    expect(body.data.state.status).toBe("running");
  });
});

describe("nothing of it leaves the sample", () => {
  const tab = { company: DACH };
  const begin = async (): Promise<string> =>
    (await tourOf("dora", DACH, { do: "start" })).project.id;
  const quiet = () => {
    expect(mails).toEqual([]);
    for (const model of ["Notice", "ProcessRun", "AutomationRun"]) {
      expect(all(model), model).toEqual([]);
    }
  };

  it("a request is there, and nobody hears of it", async () => {
    const id = await begin();
    get("Submit", id)!.emailAddress = "kira@example.com";
    const asked = await call(
      route.requests,
      { id },
      {
        ...tab,
        path: `submits/${id}/requests`,
        body: { requests: [{ kind: "photo", title: "Zählerkasten" }] },
      }
    );
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(all("ProjectRequest")).toHaveLength(1);
    quiet();
  });

  it("the next step starts no Regel and no Ablauf", async () => {
    const id = await begin();
    const [step] = all("Step");
    const answer = await call(
      route.step,
      { id, stepId: String(step._id) },
      { ...tab, method: "PUT", body: { title: "Neu" } }
    );
    expect(answer.status).toBe(200);
    quiet();
  });

  it("no appointment and no task outside of it", async () => {
    const submitId = await begin();
    const booked = await call(
      route.bookings,
      {},
      { ...tab, body: { submitId, startDate: "2027-02-01", days: 1 } }
    );
    expect(booked.status).toBe(409);
    expect(all("MontageBooking")).toEqual([]);
    const task = await call(
      route.tasks,
      {},
      { ...tab, body: { submitId, title: "Anrufen" } }
    );
    expect(task.status).toBe(400);
    expect(task.body.fields.submitId).toMatch(/Beispielprojekt/);
    expect(all("Task")).toEqual([]);
  });

  it("its messages are news to nobody", async () => {
    joinCompany(DACH, "karl", ["all:*"]);
    const id = await begin();
    const [chat] = all("Chat");
    const message = (submitId: string) =>
      put("Message", {
        tenantId: DACH,
        submitId: new Types.ObjectId(submitId),
        chatId: chat._id,
        stepId: null,
        sentByUserId: PEOPLE.dora,
        deletedAt: null,
        createdAt: new Date(),
      });
    message(id);
    message(PROJECTS.dach);
    as("karl");
    const { body } = await call(route.unread, {}, tab);
    expect(Object.keys(body.data)).toEqual([PROJECTS.dach]);
  });
});

describe("the assistant in it", () => {
  const tab = { company: DACH };
  const question = (data: object) => {
    as("dora");
    return call(route.assistant, {}, { ...tab, body: { question: data } });
  };
  const SAID = { text: "Was ist zu tun?", tour: true };

  it("asks Claude only as often as the company wants", async () => {
    await switchOn(DACH, { ...ALL_ON, tour: { answers: "saved" } });
    await tourOf("dora", DACH, { do: "start" });
    expect((await tourOf("dora", DACH)).questionsLeft).toBe(0);
    expect((await question(SAID)).status).toBe(429);

    await switchOn(DACH, { ...ALL_ON, tour: { questions: 2 } });
    const { takesTourQuestion } =
      await import("../../../app/[locale]/api/dashboard/_tour");
    const take = () =>
      inCompany(DACH, () =>
        takesTourQuestion({ dbUserId: PEOPLE.dora } as never)
      );
    expect(await Promise.all([take(), take(), take()])).toEqual([
      true,
      true,
      false,
    ]);
    expect((await tourOf("dora", DACH)).questionsLeft).toBe(0);
    expect((await question(SAID)).status).toBe(429);
    // From the beginning they are there again.
    await tourOf("dora", DACH, { do: "start" });
    expect((await tourOf("dora", DACH)).questionsLeft).toBe(2);
  });

  const BOOKING = proposalAction("bookingPlan", {});
  const chatWith = (submitId: string, action: ProposalAction) =>
    put("AssistantChat", {
      tenantId: DACH,
      ownerId: new Types.ObjectId(PEOPLE.dora),
      submitId: new Types.ObjectId(submitId),
      messages: [],
      proposals: [
        {
          id: "v1",
          card: JSON.stringify({
            title: "Karte",
            lines: [{ label: "Was", value: "etwas" }],
            action,
          }),
          state: "open",
          reason: null,
          changedAt: new Date(),
        },
      ],
      goneFiles: [],
      toldUntil: new Date(),
      contextTokens: 0,
      words: [],
      noticed: [],
      run: null,
    });
  const decide = async (submitId: string) => {
    as("dora");
    const { body } = await call(
      route.decision,
      {},
      {
        ...tab,
        path: `assistant/decision?submitId=${submitId}`,
        body: { id: "v1", to: "running" },
      }
    );
    return body.data.proposal?.state ?? body.data;
  };

  it("practises what would leave the sample, and does the rest", async () => {
    const id = await begin();
    chatWith(id, BOOKING);
    expect(await decide(id)).toBe("practised");
    expect(all("AssistantChat")[0].proposals[0].state).toBe("practised");

    all("AssistantChat").forEach(({ _id }) =>
      // A fresh conversation.
      Object.assign(get("AssistantChat", String(_id))!, {
        submitId: new Types.ObjectId(PROJECTS.holzOther),
      })
    );
    chatWith(id, proposalAction("requestsAsk", { submitId: id }));
    expect(await decide(id)).toBe("running");
  });

  it("in a real project, or without the switch, cards are real", async () => {
    chatWith(PROJECTS.dach, BOOKING);
    expect(await decide(PROJECTS.dach)).toBe("running");
    const id = await begin();
    chatWith(id, BOOKING);
    const { tour: _, ...without } = ALL_ON;
    await switchOn(DACH, without);
    expect(await decide(id)).toBe("running");
  });

  const begin = async (): Promise<string> =>
    (await tourOf("dora", DACH, { do: "start" })).project.id;
});
