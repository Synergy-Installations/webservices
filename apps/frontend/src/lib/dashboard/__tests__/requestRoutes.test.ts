import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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
const requests = () => import(`${API}/submits/[id]/requests/route`);
const suggestions = () =>
  import(`${API}/submits/[id]/requests/suggestions/route`);
const one = () => import(`${API}/submits/[id]/requests/[requestId]/route`);
const files = () =>
  import(`${API}/submits/[id]/requests/[requestId]/files/route`);
const answer = () =>
  import(`${API}/submits/[id]/requests/[requestId]/answer/route`);
const check = () =>
  import(`${API}/submits/[id]/requests/[requestId]/check/route`);
const uploadToken = () => import(`${API}/submits/[id]/upload-token/route`);
const orderFiles = () => import(`${API}/submits/[id]/order-files/route`);
const progress = () => import(`${API}/submits/[id]/progress/route`);
const overview = () => import(`${API}/requests/route`);
const remind = () => import(`${API}/requests/remind/route`);

type Who = Person | [Person, string];
const ON = {
  customerRequests: true,
  customerProgress: true,
  notificationCenter: true,
} as const;

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);
afterEach(() => vi.unstubAllGlobals());
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

const day = (from: number) =>
  new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);

/** The office asks; the ids of what Karl or the crew have to answer. */
async function ask(
  list: object[],
  { who = "olga", submitId = PROJECT }: { who?: Who; submitId?: string } = {}
): Promise<string[]> {
  const before = new Set(world.list("ProjectRequest").map(({ _id }) => _id));
  const { status, body } = await world.call(
    who,
    await requests(),
    { id: submitId },
    { body: { requests: list } }
  );
  expect(body).toMatchObject({ success: true });
  expect(status).toBe(201);
  return world
    .list("ProjectRequest")
    .filter(({ _id }) => !before.has(_id))
    .map(({ _id }) => String(_id));
}
const PHOTO = { kind: "photo", title: "Foto vom Zählerkasten" };

const file = (name: string, submitId = PROJECT) => ({
  name,
  filePath: `/user-upload/dashboard/${submitId}/${name}`,
  size: 1000,
  type: "image/jpeg",
});
const at = (requestId: string, submitId = PROJECT) => ({
  id: submitId,
  requestId,
});
const upload = async (who: Who, requestId: string, name: string) =>
  world.call(who, await files(), at(requestId), { body: { file: file(name) } });
const hand = async (who: Who, requestId: string, body: object) =>
  world.call(who, await answer(), at(requestId), { body });
const decide = async (requestId: string, body: object, who: Who = "olga") =>
  world.call(who, await one(), at(requestId), { body, method: "PATCH" });
const seen = async (who: Who, submitId = PROJECT) =>
  (await world.call(who, await requests(), { id: submitId })).body?.data;
const stored = (requestId: string) => world.get("ProjectRequest", requestId)!;

describe("asking", () => {
  it("is there for the customer at once, with one mail for everything", async () => {
    await ask([PHOTO, { kind: "number", title: "Verbrauch", unit: "kWh" }]);
    const data = await seen("karl");
    expect(data.isOffice).toBe(false);
    expect(data.requests.map((r: { title: string }) => r.title)).toEqual([
      "Foto vom Zählerkasten",
      "Verbrauch",
    ]);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("karl@example.com");
    expect(mails[0].text).toContain("Foto vom Zählerkasten");
    expect(mails[0].text).toContain("Verbrauch");
    expect(mails[0].text).toMatch(/\/dashboard\/submits\/0+11\?anforderung=/);
  });

  it("is not open to others", async () => {
    await ask([PHOTO]);
    for (const who of ["fremd", "hanna", "petra"] as const) {
      const { status } = await world.call(who, await requests(), {
        id: PROJECT,
      });
      expect([403, 404]).toContain(status);
    }
    // Otto reads everything, but does not look after the order.
    for (const who of ["karl", "mario", "fremd", "otto"] as const) {
      const { status } = await world.call(
        who,
        await requests(),
        { id: PROJECT },
        { body: { requests: [PHOTO] } }
      );
      expect([403, 404]).toContain(status);
    }
  });

  it("shows the crew only what the crew was asked for", async () => {
    await ask([PHOTO, { ...PHOTO, title: "Foto vom Gerüst", to: "crew" }]);
    const titles = async (who: Who) =>
      (await seen(who)).requests.map((r: { title: string }) => r.title);
    expect(await titles("mario")).toEqual(["Foto vom Gerüst"]);
    expect(await titles("karl")).toEqual(["Foto vom Zählerkasten"]);
    expect(await titles("otto")).toHaveLength(2);
  });

  it("does not happen twice with a second click", async () => {
    const same = [{ ...PHOTO, clientId: "w1-s0" }];
    await ask(same);
    await ask(same);
    expect(world.list("ProjectRequest")).toHaveLength(1);
    expect(mails).toHaveLength(1);
  });

  it("takes neither strangers nor folders of another project", async () => {
    const vault = world.put("Vault", {
      submitId: oid(OTHER_PROJECT),
      title: "Fremd",
      members: [],
    });
    for (const request of [
      { ...PHOTO, to: "person", toUserId: PEOPLE.fremd._id },
      { ...PHOTO, vaultId: vault },
      { ...PHOTO, picture: id(99) },
      { kind: "date", title: "Tag", days: [day(30)], reserves: true },
    ]) {
      const { status } = await world.call(
        "olga",
        await requests(),
        { id: PROJECT },
        { body: { requests: [request] } }
      );
      expect(status, JSON.stringify(request)).toBe(400);
    }
    expect(mails).toHaveLength(0);
  });

  it("is off with the switch", async () => {
    await ask([PHOTO]);
    await world.setSwitches({});
    for (const who of ["karl", "otto"] as const) {
      const { status } = await world.call(who, await requests(), {
        id: PROJECT,
      });
      expect(status).toBeGreaterThanOrEqual(400);
    }
  });
});

describe("handing over", () => {
  it("keeps a photo until it is handed over, then puts it into a folder", async () => {
    const [requestId] = await ask([PHOTO]);
    expect((await upload("karl", requestId, "a.jpg")).status).toBe(201);
    // A closed page: it is still there, and only for Karl.
    expect((await seen("karl")).requests[0].drafts).toHaveLength(1);
    expect((await seen("otto")).requests[0].drafts).toHaveLength(0);
    expect(world.list("Asset")).toHaveLength(0);

    const { status } = await hand("karl", requestId, {
      files: [file("a.jpg").filePath],
    });
    expect(status).toBe(200);
    expect((await seen("otto")).requests[0]).toMatchObject({
      state: "answered",
      answer: { files: [{ name: "a.jpg" }] },
    });
    expect((await seen("otto")).count).toEqual({ all: 1, there: 1 });
    const [asset] = world.list("Asset");
    const vault = world.get("Vault", String(asset.vaultId))!;
    expect(vault.title).toBe("Vom Kunden");
    expect(vault.visibility).not.toBe("public");
    expect(
      vault.members.map(({ userUid }: { userUid: unknown }) => String(userUid))
    ).not.toContain(PEOPLE.mario._id);
  });

  it("counts a second click once", async () => {
    const [requestId] = await ask([PHOTO]);
    await upload("karl", requestId, "a.jpg");
    const body = { files: [file("a.jpg").filePath] };
    expect((await hand("karl", requestId, body)).status).toBe(200);
    expect((await hand("karl", requestId, body)).status).toBe(200);
    expect(world.list("Asset")).toHaveLength(1);
    expect(
      stored(requestId).history.map(({ what }: { what: string }) => what)
    ).toEqual(["created", "answered"]);
  });

  it("replaces it as long as nobody has accepted it", async () => {
    const [requestId] = await ask([PHOTO]);
    await upload("karl", requestId, "a.jpg");
    await hand("karl", requestId, { files: [file("a.jpg").filePath] });
    await upload("karl", requestId, "b.jpg");
    await hand("karl", requestId, { files: [file("b.jpg").filePath] });
    expect(world.list("Asset").map(({ asset }) => asset.name)).toEqual([
      "b.jpg",
    ]);
    expect((await decide(requestId, { action: "accept" })).status).toBe(200);
    expect((await upload("karl", requestId, "c.jpg")).status).toBe(409);
    const late = await hand("karl", requestId, {
      files: [file("b.jpg").filePath],
    });
    expect(late.status).toBe(409);
  });

  it("is only for who was asked, in their own project", async () => {
    const [crew] = await ask([{ ...PHOTO, to: "crew" }]);
    const [theirs] = await ask([PHOTO], { submitId: OTHER_PROJECT });
    for (const [requestId, submitId] of [
      [crew, PROJECT],
      [theirs, OTHER_PROJECT],
      // Named in the project Karl may open.
      [theirs, PROJECT],
    ]) {
      const { status } = await world.call(
        "karl",
        await answer(),
        at(requestId, submitId),
        { body: { text: "x", files: [file("a.jpg").filePath] } }
      );
      expect([403, 404]).toContain(status);
      const added = await world.call(
        "karl",
        await files(),
        at(requestId, submitId),
        { body: { file: file("a.jpg", submitId) } }
      );
      expect([403, 404]).toContain(added.status);
    }
    expect(stored(crew).state).toBe("open");
    expect(stored(theirs).state).toBe("open");
  });

  it("takes no file of another project, and nobody else's", async () => {
    const [requestId] = await ask([PHOTO]);
    const foreign = await world.call("karl", await files(), at(requestId), {
      body: { file: file("a.jpg", OTHER_PROJECT) },
    });
    expect(foreign.status).toBe(400);
    const paper = await world.call("karl", await files(), at(requestId), {
      body: { file: { ...file("a.pdf"), type: "application/pdf" } },
    });
    expect(paper.status).toBe(400);
    const unknown = await hand("karl", requestId, {
      files: [file("internal.jpg").filePath],
    });
    expect(unknown.status).toBe(400);
  });

  it("never takes or removes a file that is in the project already", async () => {
    const contract = file("synergy-upload-1-vertrag.jpg");
    const vault = world.put("Vault", {
      submitId: oid(PROJECT),
      title: "Verträge",
      visibility: "public",
    });
    const theirs = world.put("Asset", {
      submitId: oid(PROJECT),
      vaultId: oid(vault),
      createdByUserId: oid(PEOPLE.olga._id),
      asset: contract,
    });
    const [requestId] = await ask([PHOTO]);
    const named = await upload("karl", requestId, contract.name);
    expect(named.status).toBe(400);
    expect((await hand("karl", requestId, { add: contract })).status).toBe(400);
    expect(stored(requestId)).toMatchObject({ state: "open", drafts: [] });

    // Even if the office hangs it up elsewhere after it was handed over.
    await upload("karl", requestId, "a.jpg");
    await hand("karl", requestId, { files: [file("a.jpg").filePath] });
    const copy = world.put("Asset", {
      submitId: oid(PROJECT),
      vaultId: oid(vault),
      createdByUserId: oid(PEOPLE.olga._id),
      asset: file("a.jpg"),
    });
    await upload("karl", requestId, "b.jpg");
    await hand("karl", requestId, { files: [file("b.jpg").filePath] });
    const left = world.list("Asset").map(({ _id }) => String(_id));
    expect(left).toEqual(expect.arrayContaining([theirs, copy]));
    expect(left).toHaveLength(3);
  });

  it("says so if it was withdrawn while the photo was on its way", async () => {
    const [requestId] = await ask([PHOTO]);
    const revision = stored(requestId).revision ?? 0;
    await decide(requestId, { action: "withdraw", revision });
    // Karl does not see it any more; what he sends goes nowhere.
    expect((await seen("karl")).requests).toEqual([]);
    const late = await upload("karl", requestId, "a.jpg");
    expect(late.status).toBe(409);
    expect(late.body.error).toMatch(/nicht mehr gebraucht/);
    expect(stored(requestId).drafts ?? []).toEqual([]);
  });

  it("is possible after the deadline, too", async () => {
    const [requestId] = await ask([{ kind: "text", title: "Farbe?" }]);
    stored(requestId).dueDate = day(-3);
    expect((await seen("karl")).requests[0].isLate).toBe(true);
    expect((await hand("karl", requestId, { text: "Rot" })).status).toBe(200);
  });

  it("adds a file the assistant was given to what is there", async () => {
    const [requestId] = await ask([PHOTO]);
    await hand("karl", requestId, { add: file("a.jpg") });
    await hand("karl", requestId, { add: file("b.jpg") });
    expect(
      stored(requestId).answer.files.map(({ name }: { name: string }) => name)
    ).toEqual(["a.jpg", "b.jpg"]);
    const foreign = await hand("karl", requestId, {
      add: file("c.jpg", OTHER_PROJECT),
    });
    expect(foreign.status).toBe(400);
  });
});

describe("a day somebody picks", () => {
  /** The next working day that far away. */
  const workday = (from: number): string => {
    const weekday = new Date(`${day(from)}T12:00:00Z`).getUTCDay();
    return weekday === 0 || weekday === 6 ? workday(from + 2) : day(from);
  };

  it("is reserved for them, if it is still free in that moment", async () => {
    await world.setSwitches({ ...ON, bookingHold: true });
    // Only teams that say what they can do are planned.
    world.get("Team", id(40))!.capabilities = ["komponenten:speicher"];
    const days = [workday(30), workday(40)];
    const request = { kind: "date", title: "Montage", days, reserves: true };
    const [mine] = await ask([request]);
    const [theirs] = await ask([request], { submitId: OTHER_PROJECT });
    expect((await hand("karl", mine, { text: day(99) })).status).toBe(400);
    const picked = await hand("karl", mine, { text: days[0] });
    expect(picked.body.error).toBeUndefined();
    const booked = () =>
      world
        .list("Booking")
        .filter(({ status }) => status !== "cancelled")
        .map(({ inquiryId, startDate, status, bookedBy }) => [
          String(inquiryId),
          startDate,
          status,
          bookedBy,
        ]);
    expect(booked()).toEqual([[PROJECT, days[0], "reserved", "customer"]]);

    // The only team is taken now.
    const late = await world.call(
      "berta" as Person,
      await answer(),
      at(theirs, OTHER_PROJECT),
      { body: { text: days[0] } }
    );
    expect(late.status).toBe(409);
    expect(late.body.error).toMatch(/inzwischen vergeben/);
    expect(stored(theirs).state).toBe("open");
    expect(booked()).toHaveLength(1);

    // Another day instead: the first one is free again.
    await hand("karl", mine, { text: days[1] });
    expect(booked()).toEqual([[PROJECT, days[1], "reserved", "customer"]]);

    // Not stored after all: as if nothing had happened.
    const { reserveDay } = await import(`${BACKEND}/requests/pickDay`);
    const actor = { userId: "clerk_karl", dbUserId: PEOPLE.karl._id };
    await world.in("synergie", async () =>
      (await reserveDay(PROJECT, days[0], actor)).undo()
    );
    expect(booked()).toEqual([[PROJECT, days[1], "reserved", "customer"]]);
  });
});

describe("what the office decides", () => {
  it("says why it is needed again, and Karl reads it", async () => {
    const [requestId] = await ask([{ kind: "text", title: "Farbe?" }]);
    await hand("karl", requestId, { text: "Rot" });
    mails.length = 0;
    const without = await decide(requestId, { action: "again" });
    expect(without.status).toBe(400);
    const { status } = await decide(requestId, {
      action: "again",
      reason: "Welches Rot genau?",
      dueDate: day(5),
    });
    expect(status).toBe(200);
    expect(mails.at(-1)?.text).toContain("Welches Rot genau?");
    expect((await seen("karl")).requests[0]).toMatchObject({
      state: "again",
      reason: "Welches Rot genau?",
    });
  });

  it("is not for others, and not on top of what changed meanwhile", async () => {
    const [requestId] = await ask([{ kind: "text", title: "Farbe?" }]);
    for (const who of ["karl", "mario"] as const) {
      const { status } = await decide(requestId, { action: "withdraw" }, who);
      expect([403, 404]).toContain(status);
    }
    await hand("karl", requestId, { text: "Rot" });
    const old = await decide(requestId, { action: "accept", revision: 0 });
    expect(old.status).toBe(409);
  });

  it("reminds by hand once a day", async () => {
    const [requestId] = await ask([PHOTO]);
    mails.length = 0;
    expect((await decide(requestId, { action: "remind" })).status).toBe(200);
    expect(mails).toHaveLength(1);
    expect((await decide(requestId, { action: "remind" })).status).toBe(409);
    expect(mails).toHaveLength(1);
  });
});

it("says what nobody hears about yet", async () => {
  const told = async (list: object[]) =>
    (
      await world.call(
        "olga",
        await requests(),
        { id: PROJECT },
        { body: { requests: list } }
      )
    ).body.data.told;
  expect(await told([PHOTO])).toMatchObject({ unheard: 0 });
  const project = world.get("Submit", PROJECT)!;
  // Nobody on site has been chosen yet.
  project.members = project.members.filter(
    ({ userUid }: { userUid: unknown }) => String(userUid) !== PEOPLE.mario._id
  );
  project.montage = undefined;
  const mixed = await told([PHOTO, { ...PHOTO, to: "crew" }]);
  expect(mixed).toMatchObject({ unheard: 1 });
  expect(mixed.people).toBeGreaterThan(0);
});

describe("another company", () => {
  it("sees and does nothing here, and nothing of it is seen there", async () => {
    const [here] = await ask([PHOTO]);
    const [there] = await ask([PHOTO], {
      who: ["hanna", HOLZ],
      submitId: HOLZ_PROJECT,
    });
    for (const [who, requestId, submitId] of [
      [["hanna", HOLZ], here, PROJECT],
      ["olga", there, PROJECT],
    ] as const) {
      const { status } = await world.call(
        who as Who,
        await one(),
        at(requestId, submitId),
        { method: "PATCH", body: { action: "withdraw" } }
      );
      expect([403, 404]).toContain(status);
    }
    const { body } = await world.call(["hanna", HOLZ], await overview());
    expect(
      body.data.projects.map(({ submitId }: { submitId: string }) => submitId)
    ).toEqual([HOLZ_PROJECT]);
  });

  it("of guests is asked and told like everybody it concerns", async () => {
    // Nothing of the customer is theirs.
    await ask([PHOTO]);
    world.put("User", {
      _id: id(9),
      createdUserAuthId: "clerk_gustl",
      emailAddress: "gustl@example.com",
      accessRights: [],
      accessRightsSyncedAt: new Date(),
      status: "complete",
    });
    world.get("Submit", PROJECT)!.members.push({
      userUid: id(9),
      rights: ["read"],
    });
    const gustl = "gustl" as Person;
    expect((await seen(gustl)).requests).toEqual([]);
    await ask([{ ...PHOTO, title: "Nachweis", to: "person", toUserId: id(9) }]);
    expect(
      (await seen(gustl)).requests.map((r: { title: string }) => r.title)
    ).toEqual(["Nachweis"]);
    expect((await seen("karl")).requests).toHaveLength(1);
  });
});

describe("files", () => {
  it("are uploaded and opened only by who was asked, and the office", async () => {
    const [requestId] = await ask([PHOTO]);
    const token = async (who: Who) =>
      world.call(
        who,
        await uploadToken(),
        { id: PROJECT },
        {
          body: {
            filename: "a.jpg",
            contentType: "image/jpeg",
            size: 10,
            purpose: "request",
            requestId,
          },
        }
      );
    expect([403, 404]).toContain((await token("mario")).status);
    expect([403, 404]).toContain((await token("fremd")).status);
    // Allowed; only the storage is not set up here.
    expect((await token("karl")).status).toBe(500);

    // The storage has every file; who gets one is up to the route.
    vi.stubGlobal("fetch", async () => new Response("photo"));
    await upload("karl", requestId, "a.jpg");
    const open = async (who: Who) =>
      (
        await world.call(
          who,
          await orderFiles(),
          { id: PROJECT },
          {
            query: `?kind=request&item=${requestId}&file=${encodeURIComponent(
              file("a.jpg").filePath
            )}`,
          }
        )
      ).status;
    // Not handed over: nobody but Karl knows of it.
    expect(await open("otto")).toBe(404);
    await hand("karl", requestId, { files: [file("a.jpg").filePath] });
    expect(await open("mario")).toBe(404);
    expect(await open("fremd")).toBe(404);
    expect(await open("otto")).toBe(200);
    expect(await open("karl")).toBe(200);
  });
});

describe("the check of a photo", () => {
  it("needs its switch and an own photo", async () => {
    const [requestId] = await ask([PHOTO]);
    await upload("karl", requestId, "a.jpg");
    const look = async (filePath: string) =>
      (
        await world.call("karl", await check(), at(requestId), {
          body: { filePath, picture: "/9j/4AAQSkZJRg==" },
        })
      ).status;
    expect(await look(file("a.jpg").filePath)).toBeGreaterThanOrEqual(400);
    await world.setSwitches({ ...ON, requestPhotoCheck: true });
    expect(await look(file("b.jpg").filePath)).toBe(400);
  });
});

describe("„Warten auf Kunden“", () => {
  it("is for the office, and reminds of several at once", async () => {
    const made = [
      ...(await ask([PHOTO])),
      ...(await ask([PHOTO], { submitId: OTHER_PROJECT })),
    ];
    for (const requestId of made) stored(requestId).askedOn = day(-4);
    for (const who of ["karl", "mario", "fremd"] as const) {
      expect((await world.call(who, await overview())).status).toBe(403);
    }
    const { body } = await world.call("olga", await overview());
    expect(body.data.projects).toHaveLength(2);
    expect(body.data.projects[0]).toMatchObject({
      days: 4,
      count: { all: 1, there: 0 },
      mayRemind: true,
    });
    mails.length = 0;
    const send = async () =>
      (
        await world.call(
          "olga",
          await remind(),
          {},
          { body: { submitIds: [PROJECT, OTHER_PROJECT, HOLZ_PROJECT] } }
        )
      ).body.data;
    expect(await send()).toMatchObject({ projects: 2, failed: 0 });
    expect(mails.map(({ to }) => to).sort()).toEqual([
      "berta@example.com",
      "karl@example.com",
    ]);
    expect(await send()).toMatchObject({ projects: 0 });
    expect(mails).toHaveLength(2);
  });
});

describe("a closed project", () => {
  it("is waited for only with what was asked for after closing", async () => {
    await ask([PHOTO]);
    await new Promise((done) => setTimeout(done, 5));
    world.put("ProjectClosing", {
      submitId: oid(PROJECT),
      entries: [],
      closedAt: new Date(),
    });
    const titles = async () =>
      (
        await world.call("olga", await overview(), {})
      ).body.data.projects.flatMap(
        ({ missing }: { missing: { title: string }[] }) =>
          missing.map(({ title }) => title)
      );
    expect(await titles()).toEqual([]);
    await new Promise((done) => setTimeout(done, 5));
    await ask([{ ...PHOTO, title: "Foto vom Schaden" }]);
    expect(await titles()).toEqual(["Foto vom Schaden"]);
  });
});

describe("numbers", () => {
  it("are read the way people write them here", async () => {
    for (const [typed, kept] of [
      ["4.350", "4350"],
      ["12 400,5", "12400.5"],
      ["4,35", "4.35"],
      ["0.125", "0.125"],
      ["63.5", "63.5"],
    ]) {
      const [requestId] = await ask([{ kind: "number", title: typed }]);
      expect((await hand("karl", requestId, { text: typed })).status).toBe(200);
      expect(stored(requestId).answer.text).toBe(kept);
    }
  });
});

describe("reminders by themselves", () => {
  type Count = Record<"overdue" | "reminded" | "givenUp", number>;
  const run = async (now: Date): Promise<Count> => {
    const { runRequestReminders } = await import(
      `${BACKEND}/requests/reminderRun`
    );
    return world.in("synergie", () => runRequestReminders(now));
  };
  const NOON = (daysAhead: number) => new Date(`${day(daysAhead)}T11:00:00Z`);
  const NIGHT = (daysAhead: number) => new Date(`${day(daysAhead)}T01:00:00Z`);

  it("come by day, not at night, and never once it is there", async () => {
    const [photo, text] = await ask([
      { ...PHOTO, dueDate: day(7) },
      { kind: "text", title: "Farbe?", dueDate: day(7) },
    ]);
    mails.length = 0;
    expect((await run(NIGHT(8))).reminded).toBe(0);
    await hand("karl", text, { text: "Rot" });
    mails.length = 0;
    expect(await run(NOON(8))).toMatchObject({ overdue: 1, reminded: 1 });
    expect(mails).toHaveLength(1);
    expect(mails[0].text).toContain("Foto vom Zählerkasten");
    expect(mails[0].text).not.toContain("Farbe?");
    // Once a day, and the deadline is told only once.
    expect(await run(NOON(8))).toMatchObject({ overdue: 0, reminded: 0 });
    await decide(photo, { action: "withdraw" });
    mails.length = 0;
    expect(await run(NOON(30))).toMatchObject({ reminded: 0, givenUp: 0 });
    expect(mails).toHaveLength(0);
  });

  it("never come from the sample project, and nobody waits for it", async () => {
    // That asking there tells nobody: portal/__tests__/tour.test.ts.
    await ask([{ ...PHOTO, dueDate: day(1) }]);
    const submits = world.db.of("Submit");
    submits.set(PROJECT, { ...submits.get(PROJECT)!, isSample: true });
    mails.length = 0;
    for (const ahead of [2, 5, 8, 11]) {
      expect(await run(NOON(ahead))).toMatchObject({
        reminded: 0,
        givenUp: 0,
      });
    }
    expect(mails).toEqual([]);
    const { body } = await world.call("olga", await overview(), {});
    expect(body.data.projects).toEqual([]);
  });

  it("end with a word to the office", async () => {
    await ask([{ ...PHOTO, dueDate: day(1) }]);
    for (const ahead of [2, 5, 8]) {
      expect((await run(NOON(ahead))).reminded).toBe(1);
    }
    mails.length = 0;
    expect(await run(NOON(11))).toMatchObject({ reminded: 0, givenUp: 1 });
    expect(mails.some(({ to }) => to === "karl@example.com")).toBe(false);
    expect(mails.length).toBeGreaterThan(0);
    expect(await run(NOON(12))).toMatchObject({ reminded: 0, givenUp: 0 });
  });

  it.each([
    ["needed", 0],
    ["weekly", 0],
    ["all", 1],
  ])("news: „%s“", async (mail, count) => {
    world.put("PersonalSetup", {
      userId: oid(PEOPLE.karl._id),
      notices: { updates: { mail, app: "needed" } },
      updatedAt: new Date(),
    });
    // What is needed always comes at once.
    const [requestId] = await ask([{ kind: "text", title: "Farbe?" }]);
    expect(mails).toHaveLength(1);
    await hand("karl", requestId, { text: "Rot" });
    mails.length = 0;
    // That is only news.
    await decide(requestId, { action: "accept" });
    const own = mails.filter(({ to }) => to === "karl@example.com");
    expect(own).toHaveLength(count);
    expect(JSON.stringify(own)).not.toMatch(/Olga|Otto/);
    const [notice] = world
      .list("Notice")
      .filter(({ occasion }) => occasion === "progress");
    expect(!!notice.mailAt).toBe(mail === "weekly");
  });
});

describe("the page of the customer", () => {
  const page = async (who: Who, submitId = PROJECT) =>
    world.call(who, await progress(), { id: submitId });

  it("shows how far it is, and nothing internal", async () => {
    await ask([
      { ...PHOTO, hint: "Die Tür offen." },
      { ...PHOTO, title: "Einkauf prüfen", to: "crew" },
    ]);
    world.put("Vault", {
      submitId: oid(PROJECT),
      title: "Kalkulation intern",
      visibility: "private",
      members: [],
    });
    const { status, body } = await page("karl");
    expect(status).toBe(200);
    expect(body.data.lines[0].stages).toHaveLength(5);
    expect(body.data.news.length).toBeGreaterThan(0);
    const shown = JSON.stringify(body.data);
    for (const internal of [
      "Kalkulation",
      "Montage vorbereiten",
      "Einkauf prüfen",
      "Otto",
      "Mario",
      "history",
    ]) {
      expect(shown, internal).not.toContain(internal);
    }
    // Nor does what is asked for say who or how often.
    expect(JSON.stringify(await seen("karl"))).not.toMatch(
      /Otto|Einkauf|history|remind|originKey/
    );
  });

  it("is the same as a preview in the office, and closed for others", async () => {
    const own = (await page("karl")).body.data;
    const preview = (await page("otto")).body.data;
    expect({ ...preview, isPreview: false }).toEqual({
      ...own,
      isPreview: false,
    });
    for (const who of ["mario", "fremd", "hanna"] as const) {
      expect([403, 404]).toContain((await page(who)).status);
    }
    expect([403, 404]).toContain((await page("karl", OTHER_PROJECT)).status);
  });

  it("is off with its switch", async () => {
    await world.setSwitches({ customerRequests: true });
    expect((await page("karl")).status).toBeGreaterThanOrEqual(400);
  });

  it("knows the step only as a part of the work", async () => {
    world.get("Step", STEP)!.title = "Interner Name";
    expect(JSON.stringify((await page("karl")).body)).not.toContain(
      "Interner Name"
    );
  });
});

it("suggests only to who may ask", async () => {
  await world.setSwitches({ ...ON, services: true });
  const list = async (who: Who) =>
    world.call(who, await suggestions(), { id: PROJECT });
  expect((await list("olga")).status).toBe(200);
  expect([403, 404]).toContain((await list("karl")).status);
  expect([403, 404]).toContain((await list("mario")).status);
});
