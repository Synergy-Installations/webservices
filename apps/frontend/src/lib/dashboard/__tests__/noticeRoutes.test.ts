import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  mails,
  oid,
  OTHER_PROJECT,
  OTHER_STEP,
  PEOPLE,
  type Person,
  PRIVATE_STEP,
  PROJECT,
  state,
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

const BACKEND = "@com.synergy/frontend-backend-dashboard";
const API = "../../../app/[locale]/api/dashboard";
const list = () => import(`${API}/notices/route`);
const own = () => import(`${API}/personal/notices/route`);
type Who = Person | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const ON = {
  notificationCenter: true,
  taskReminders: true,
  stepTasks: true,
} as const;
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

const at = (company: string, work: () => Promise<unknown>) =>
  world.in(company, work);
const settings = async (person: Person, notices: object) =>
  world.put("PersonalSetup", {
    userId: oid(PEOPLE[person]._id),
    notices,
    updatedAt: new Date(),
  });
const emit = async (name: string, data: object, company = "synergie") => {
  const { emitEvent } = await import(`${BACKEND}/platform/events`);
  await at(company, () => emitEvent(name, { byUserId: null, ...data }));
};
const notices = async (who: Who) => {
  const { status, body } = await world.call(who, await list());
  expect(status).toBe(200);
  return body.data as {
    unread: number;
    rows: {
      _id: string;
      text: string;
      projectName: string | null;
      isNew: boolean;
    }[];
  };
};
const texts = async (who: Who) =>
  (await notices(who)).rows.map(({ text }) => text).sort();

/* ------------------------------------------------ what mails always did -- */

const write = async (from: Person, stepId = STEP) => {
  const route = await import(
    `${API}/submits/[id]/steps/[stepId]/messages/route`
  );
  const answer = await world.call(
    from,
    route,
    { id: PROJECT, stepId },
    { body: { message: "Wann kommt ihr?", clientId: `c-${Math.random()}` } }
  );
  expect(answer.status).toBe(201);
};
const assign = async () => {
  const { sendStepAssignmentMails } = await import(`${API}/_stepAssignments`);
  // Berta has no account yet: her mail is the invitation.
  const berta = world.put("User", {
    emailAddress: "berta@example.com",
    createdUserAuthId: null,
    accessRights: [],
  });
  const member = (userUid: string) => ({ userUid, rights: ["read"] });
  await at("synergie", () =>
    sendStepAssignmentMails({
      origin: "https://synergie.cc",
      locale: "at-AT",
      submitId: PROJECT,
      stepId: STEP,
      before: [],
      after: [member(PEOPLE.petra._id), member(berta)],
      assignedByDbUserId: PEOPLE.olga._id,
    })
  );
};
const remind = async () => {
  Object.assign(world.get("Step", OTHER_STEP)!, {
    dueDate: "2027-03-01",
    assigneeId: oid(PEOPLE.petra._id),
  });
  const { sendStepReminders } = await import(
    `${BACKEND}/orders/stepReminderRun`
  );
  await at("synergie", () =>
    sendStepReminders({
      daysBefore: 1,
      origin: "https://synergie.cc",
      now: new Date("2027-03-02T06:30:00+01:00"),
    })
  );
};
const askForAccess = async () => {
  const { notifyDeciders } = await import(`${API}/_accessRequests`);
  const { NextRequest } = await import("next/server");
  await at("synergie", () =>
    notifyDeciders({
      req: new NextRequest("https://synergie.cc/x"),
      locale: "at-AT",
      submit: { _id: oid(PROJECT), title: "Dach Karl", members: [] },
      requesterName: "Fritz Fremd",
      requesterEmail: "fremd@example.com",
      message: "Bitte",
    })
  );
};
const sent = () =>
  mails.map(({ to, subject, text, html }) => ({ to, subject, text, html }));

describe("the mails there always were", () => {
  const all = { write: () => write("olga"), assign, remind, askForAccess };

  it.each(Object.entries(all))(
    "%s: the same with the function on as with it off",
    async (_name, run) => {
      await world.setSwitches({ taskReminders: true, stepTasks: true });
      await run();
      const before = sent();
      expect(before.length).toBeGreaterThan(0);
      expect(world.list("Notice")).toEqual([]);

      await world.reset();
      await world.setSwitches(ON);
      await run();
      const strip = (entries: ReturnType<typeof sent>) =>
        // The id of Berta is another one in each run.
        JSON.stringify(entries);
      expect(strip(sent())).toBe(strip(before));
      expect(world.list("Notice").length).toBeGreaterThan(0);
    }
  );

  it("who wants none gets none; without an account it always comes", async () => {
    await settings("petra", { choices: { stepAssigned: { mail: "off" } } });
    await assign();
    expect(sent().map(({ to }) => to)).toEqual(["berta@example.com"]);
    expect(await texts("petra")).toEqual([]);
    // Petra is no member of the project, so she does not even see that.
  });
});

describe("the bell", () => {
  it("shows a message to who takes part, without its words", async () => {
    await write("olga");
    await write("olga");
    const { rows, unread } = await notices("mario");
    expect(unread).toBe(1);
    expect(rows).toMatchObject([
      {
        text: "Nachricht von Olga Muster in „Montage vorbereiten“",
        projectName: "Dach Karl – Karl Kunde",
        isNew: true,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Wann kommt");
    expect(await texts("olga")).toEqual([]);
    expect(await texts("fremd")).toEqual([]);
  });

  it("is quiet again once the conversation was opened", async () => {
    await write("olga");
    const route = await import(`${API}/submits/[id]/messages/read/route`);
    const answer = await world.call(
      "mario",
      route,
      { id: PROJECT },
      { body: { stepId: STEP, upTo: new Date().toISOString() } }
    );
    expect(answer.status).toBe(200);
    expect((await notices("mario")).unread).toBe(0);
  });

  it("shows nothing of an Anfrage the person may no longer open", async () => {
    await write("olga");
    expect(await texts("mario")).toHaveLength(1);
    Object.assign(world.get("Submit", PROJECT)!, { members: [] });
    expect(await texts("mario")).toEqual([]);
  });

  it("stays in its company", async () => {
    await emit("submitCreated", { submitId: HOLZ_PROJECT, source: "x" }, HOLZ);
    await emit("submitCreated", { submitId: PROJECT, source: "x" });
    expect(await texts(["hanna", HOLZ])).toEqual(["Neue Anfrage"]);
    const tenants = world
      .list("Notice")
      .map(({ userId, tenantId }) => [String(userId), tenantId]);
    expect(tenants).toContainEqual([PEOPLE.hanna._id, HOLZ]);
    expect(tenants).not.toContainEqual([PEOPLE.olga._id, HOLZ]);
    expect(tenants).not.toContainEqual([PEOPLE.hanna._id, "synergie"]);
  });

  it("money only to who sees prices, and only for their projects", async () => {
    const offerId = world.put("Offer", {
      submitId: oid(OTHER_PROJECT),
      number: "AN-1",
    });
    await emit("offerAccepted", { submitId: OTHER_PROJECT, offerId });
    expect(await texts("olga")).toEqual(["Angebot AN-1 angenommen"]);
    // Reads the project but sees no prices; sees prices but not the project.
    expect(await texts("petra")).toEqual([]);
    expect(await texts("preis")).toEqual([]);
    expect(await texts("karl")).toEqual([]);
  });

  it("an appointment to the team that goes there and to the office", async () => {
    const booking = (inquiryId: string, teamId: string) =>
      world.put("Booking", {
        inquiryId: oid(inquiryId),
        teamIds: [oid(teamId)],
        startDate: "2027-02-01",
      });
    const ours = PEOPLE.mario.montageTeamId;
    await emit("bookingCreated", {
      submitId: OTHER_PROJECT,
      bookingId: booking(OTHER_PROJECT, String(ours)),
    });
    expect(await texts("olga")).toEqual(["Neuer Montagetermin am 01.02.2027"]);
    // Mario's team goes there, but he cannot open the Anfrage.
    expect((await notices("mario")).rows).toMatchObject([
      { text: "Neuer Montagetermin am 01.02.2027", projectName: null },
    ]);
    expect(await texts("karl")).toEqual([]);
  });

  it("nobody reads or mutes for somebody else", async () => {
    await write("olga");
    const [notice] = world
      .list("Notice")
      .filter(({ userId }) => String(userId) === PEOPLE.mario._id);
    const read = await import(`${API}/notices/read/route`);
    await world.call("petra", read, {}, { body: { id: String(notice._id) } });
    expect((await notices("mario")).unread).toBe(1);
    await world.call("mario", read, {}, { body: { all: true } });
    expect((await notices("mario")).unread).toBe(0);

    const mute = await import(`${API}/notices/mute/route`);
    const body = { submitId: PROJECT, muted: true };
    expect((await world.call("petra", mute, {}, { body })).status).toBe(404);
    expect((await world.call("mario", mute, {}, { body })).status).toBe(200);
    mails.length = 0;
    await write("olga");
    expect((await notices("mario")).unread).toBe(0);
    expect(mails.map(({ to }) => to)).not.toContain("mario@example.com");
  });

  it("is not there while it is switched off", async () => {
    await world.setSwitches({});
    expect((await world.call("olga", await list())).status).toBe(404);
    expect((await world.call("olga", await own())).status).toBe(404);
  });
});

describe("collected mails", () => {
  const run = async (now: string) => {
    const { runNotices } = await import(`${BACKEND}/daily/noticeRun`);
    await at("synergie", () => runNotices(new Date(now)));
  };
  const inAWeek = new Date(Date.now() + 7 * 24 * 3_600_000).toISOString();

  beforeEach(async () => {
    await settings("mario", { choices: { message: { mail: "collected" } } });
    await write("olga");
    await write("karl", STEP);
    mails.length = 0;
  });

  it("one mail for everything, once", async () => {
    await emit("stepChanged", {
      submitId: PROJECT,
      stepId: STEP,
      previousStepId: null,
    });
    await run(new Date().toISOString());
    expect(mails).toEqual([]);
    await run(inAWeek);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "mario@example.com" });
    expect(mails[0].text).toContain("Karl Kunde: Nachricht von");
    await run(inAWeek);
    expect(mails).toHaveLength(1);
  });

  it("not what was read, and nothing of a project they left", async () => {
    const read = await import(`${API}/notices/read/route`);
    await world.call("mario", read, {}, { body: { all: true } });
    await run(inAWeek);
    expect(mails).toEqual([]);

    await write("olga");
    mails.length = 0;
    Object.assign(world.get("Submit", PROJECT)!, { members: [] });
    await run(inAWeek);
    expect(mails).toEqual([]);
  });

  it("comes later if the mail server was away", async () => {
    state.mailFails = true;
    await run(inAWeek);
    state.mailFails = false;
    await run(new Date(Date.parse(inAWeek) + 3_600_000).toISOString());
    expect(mails).toHaveLength(1);
  });
});

describe("one's own settings", () => {
  it("are kept per person and company, and nothing else gets in", async () => {
    const saved = await world.call(
      "karl",
      await own(),
      {},
      {
        method: "PUT",
        body: {
          choices: { message: { mail: "off" }, accessRights: ["all:*"] },
          quiet: { from: 20, to: 6, weekend: true },
          rhythm: "weekly",
          muted: ["x", PROJECT, OTHER_PROJECT],
        },
      }
    );
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({
      settings: {
        choices: { message: { mail: "off" } },
        quiet: { from: 20, to: 6, weekend: true },
        rhythm: "weekly",
      },
      // Only the name of the Anfrage Karl may read.
      muted: [{ id: PROJECT, name: "Dach Karl – Karl Kunde" }],
    });
    expect(saved.body.data.occasions).not.toContain("invoice");
    const petra = await world.call("petra", await own());
    expect(petra.body.data.settings.choices).toEqual({});
  });
});

describe("a private step", () => {
  it("only tells those in it", async () => {
    await write("olga", PRIVATE_STEP);
    expect(await texts("mario")).toEqual([]);
    expect(await texts("karl")).toEqual([]);
  });
});
