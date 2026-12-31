/**
 * The customer's start page and companies that are the customer, on the real
 * routes: only what is switched on, only their own project, and a second
 * person where the company wants one.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  asMember,
  call,
  get,
  HOLZ,
  id,
  joinCompany,
  openWorld,
  OPERATOR,
  PEOPLE,
  type Person,
  PROJECTS,
  put,
  resetWorld,
  setState,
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

type Route = Record<string, unknown>;
const routes: Record<string, Route> = {};
beforeAll(async () => {
  await openWorld();
  const api = "../../../app/[locale]/api/dashboard";
  Object.assign(routes, {
    view: await import(`${api}/submits/[id]/customer-view/route`),
    submit: await import(`${api}/submits/[id]/route`),
    answer: await import(`${api}/submits/[id]/offers/[offerId]/answer/route`),
    offers: await import(`${api}/submits/[id]/offers/route`),
    extra: await import(`${api}/submits/[id]/extra-services/[serviceId]/route`),
    sign: await import(`${api}/submits/[id]/signatures/sign/route`),
    guest: await import(`${api}/submits/[id]/guests/[guestId]/route`),
    projects: await import(`${api}/customer-projects/route`),
    project: await import(`${api}/customer-projects/[projectId]/route`),
    person: await import(`${api}/settings/people/[id]/route`),
  });
}, 180_000);

const CHAT = id(61);
const INTERNAL_CHAT = id(62);
const VAULT = id(63);
const OFFER = id(64);
const EXTRA = id(65);
const read = ["read"];

const HOLZ_ON = {
  companies: {},
  customerView: {},
  offers: {},
  offerAcceptOnline: {},
  extraServices: {},
};

const putOffer = (cents: number, version = 1, _id = OFFER) =>
  put("Offer", {
    _id,
    tenantId: HOLZ,
    submitId: get("Submit", PROJECTS.holz)!._id,
    seriesId: _id,
    number: "A-1",
    release: {
      state: "released",
      version,
      writtenBy: [],
      released: {
        by: { kind: "person", userId: PEOPLE.hanna },
        at: new Date(),
      },
      sent: null,
      withdrawn: null,
    },
    content: {
      title: "Dach neu",
      kind: "detail",
      tolerancePercent: null,
      variant: "standard",
      customerType: "business",
      recipient: "",
      texts: {},
      validUntil: "2099-12-31",
      tax: { rate: 0, reason: "Reverse Charge" },
      lines: [
        {
          id: "1",
          group: "labour",
          description: "Montage",
          type: "",
          quantity: 1,
          unit: "piece",
          optional: false,
          unitCents: cents,
          articleId: null,
          purchaseCents: null,
          markupPercent: null,
          price: null,
          fromClaude: false,
        },
      ],
      internalNote: "Nur für uns",
      openQuestions: [],
      calculation: null,
      textsFromClaude: false,
    },
    priceCheck: null,
    onHoldSince: null,
    answer: null,
    pdf: null,
    sentTo: null,
    sendingSince: null,
    revision: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
const putExtra = () =>
  put("ExtraService", {
    _id: EXTRA,
    tenantId: HOLZ,
    submitId: get("Submit", PROJECTS.holz)!._id,
    day: "2026-11-02",
    what: "Zusätzliche Stützen",
    persons: 2,
    hours: 3,
    material: "",
    km: 0,
    performedBy: "",
    photos: [],
    createdBy: PEOPLE.hanna,
    state: "checked",
    reason: "",
    price: { cents: 12_300 },
    sharedAt: new Date("2026-11-03T10:00:00Z"),
    confirmed: null,
    createdAt: new Date(),
  });

beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, { companies: {}, businessCustomers: {} });
  await switchOn(HOLZ, HOLZ_ON);
  await switchOn(ZAUN, { companies: {}, businessCustomers: {} });
  // Kira works at Zaun, and so does Karl.
  joinCompany(ZAUN, "kira");
  joinCompany(ZAUN, "karl");
  const content = (model: string, _id: string, people: any[]) =>
    put(model, {
      _id,
      tenantId: HOLZ,
      submitId: get("Submit", PROJECTS.holz)!._id,
      title: `${model} ${_id.slice(-2)}`,
      order: 1,
      visibility: "private",
      members: [
        asMember("hanna", ["read", "write", "assignRights"]),
        ...people,
      ],
      createdAt: new Date(),
    });
  content("Chat", CHAT, [asMember("kira", ["read", "messages", "write"])]);
  content("Chat", INTERNAL_CHAT, []);
  content("Vault", VAULT, [asMember("kira", read)]);
});

const view = async (person: Person, ask: object = {}) => {
  as(person);
  return call(routes.view, { id: PROJECTS.holz }, ask);
};
const mine = async (person: Person, ask: object = {}) => {
  as(person);
  return call(routes.projects, {}, { company: ZAUN, ...ask });
};
const take = (person: Person = "kira", submitId: string = PROJECTS.holz) =>
  mine(person, { body: { submitId } });
const link = () => all("GuestAssignment").at(-1)!;
const change = (body: object, by: Person = "zita", ask: object = {}) => {
  as(by);
  return call(
    routes.project,
    { projectId: String(link()._id) },
    {
      company: ZAUN,
      method: "PUT",
      body: { projectNumber: "", costCentre: "", userIds: [], ...body },
      ...ask,
    }
  );
};
const withPeople = (...people: Person[]) =>
  change({ userIds: people.map((person) => PEOPLE[person]) });
const opens = async (person: Person, project: string = PROJECTS.holz) => {
  as(person);
  return (await call(routes.submit, { id: project })).status;
};
const accept = (person: Person, over: object = {}, offerId = OFFER) => {
  as(person);
  return call(
    routes.answer,
    { id: PROJECTS.holz, offerId },
    {
      body: {
        accepted: true,
        name: `${person} Muster`,
        reason: "",
        version: 1,
        binding: true,
        ...over,
      },
    }
  );
};
const confirm = (person: Person) => {
  as(person);
  return call(
    routes.extra,
    { id: PROJECTS.holz, serviceId: EXTRA },
    { method: "PATCH", body: { action: "confirm" } }
  );
};
const rule = (twoFromEuros: number) =>
  switchOn(ZAUN, { companies: {}, businessCustomers: { twoFromEuros } });
const isAccepted = () => !!get("Offer", OFFER)!.answer?.accepted;

describe("the start page of the customer", () => {
  it("shows only what is meant for the customer", async () => {
    putOffer(500_000);
    putExtra();
    const { status, body } = await view("kira");
    expect(status).toBe(200);
    expect(body.data.isPreview).toBe(false);
    expect(body.data.messages.map(({ id }: any) => id)).toEqual([CHAT]);
    expect(body.data.documents.map(({ id }: any) => id)).toEqual([VAULT]);
    expect(body.data.needs.map(({ kind }: any) => kind)).toEqual([
      "offer",
      "extra",
    ]);
    expect(body.data.contact).toMatchObject({
      company: "Holz Muster",
      person: "Hanna Muster",
    });
    const sent = JSON.stringify(body);
    for (const secret of ["Nur für uns", INTERNAL_CHAT, "12300", "price"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("does not send what the company switched off", async () => {
    putOffer(500_000);
    await switchOn(HOLZ, {
      ...HOLZ_ON,
      customerView: {
        showNeeds: false,
        showContact: false,
        showDocuments: false,
        showMessages: false,
        showAppointment: false,
      },
    });
    const { body } = await view("kira");
    expect(Object.keys(body.data).sort()).toEqual([
      "isPreview",
      "next",
      "state",
    ]);
    await switchOn(HOLZ, { companies: {} });
    expect((await view("kira")).status).toBe(404);
  });

  it("is for the customer, and a preview for the office", async () => {
    for (const other of ["zita", "karl", "dora", "hugo"] as const) {
      expect((await view(other)).status).toBe(403);
    }
    const { status, body } = await view("hanna");
    expect(status).toBe(200);
    expect(body.data.isPreview).toBe(true);
    // The same as Kira sees, not what Hanna may read.
    expect(body.data.messages.map(({ id }: any) => id)).toEqual([CHAT]);
    expect((await view("kira", { company: ZAUN })).status).not.toBe(500);
    as("kira");
    const { status: foreign } = await call(routes.view, {
      id: PROJECTS.holzOther,
    });
    expect(foreign).toBe(403);
  });
});

describe("a company as the customer", () => {
  it("offers a project only to the customer in person", async () => {
    expect((await mine("kira")).body.data.open).toEqual([
      {
        submitId: PROJECTS.holz,
        company: "Holz Muster",
        title: "Projekt holz",
      },
    ]);
    const boss = await mine("zita");
    expect(boss.body.data).toMatchObject({ open: [], projects: [] });
    expect(JSON.stringify(boss.body)).not.toContain("Projekt holz");
    // Neither the head of the company nor a stranger takes it.
    expect((await take("zita")).status).toBe(404);
    expect((await take("kira", PROJECTS.holzOther)).status).toBe(404);
    expect((await take("kira", "x")).status).toBe(404);
    expect((await take("dora")).status).toBe(403);
    expect(all("GuestAssignment")).toEqual([]);
  });

  it("is taken over once, with nobody else in it so far", async () => {
    expect((await take()).status).toBe(201);
    expect(link()).toMatchObject({
      tenantId: HOLZ,
      guestCompanyId: ZAUN,
      kind: "customer",
      state: "accepted",
      people: [],
    });
    expect((await take()).status).toBe(409);
    expect((await mine("zita")).body.data.projects).toMatchObject([
      { title: "Projekt holz", company: "Holz Muster" },
    ]);
    // Being on the list opens nothing.
    expect(await opens("zita")).toBe(403);
    // Whoever has no part in it does not see it on the list.
    expect((await mine("karl")).body.data.projects).toEqual([]);
  });

  it("lets its own people in, with what the customer sees", async () => {
    await take();
    expect((await withPeople("karl")).status).toBe(200);
    expect(await opens("karl")).toBe(200);
    expect(await opens("karl", PROJECTS.holzOther)).toBe(403);
    const { body } = await view("karl");
    expect(body.data.isPreview).toBe(false);
    expect(body.data.messages.map(({ id }: any) => id)).toEqual([CHAT]);
    const inChat = get("Chat", CHAT)!.members.find(
      (member: any) => String(member.userUid) === PEOPLE.karl
    );
    expect(inChat.rights).toEqual(["read", "messages"]);
    expect(
      get("Chat", INTERNAL_CHAT)!.members.some(
        (member: any) => String(member.userUid) === PEOPLE.karl
      )
    ).toBe(false);
    as("karl");
    const project = await call(routes.submit, { id: PROJECTS.holz });
    expect(project.body.data.isForCustomer).toBe(true);
  });

  it("follows into what the office adds later", async () => {
    await take();
    await withPeople("karl");
    get("Chat", INTERNAL_CHAT)!.members.push(asMember("kira", read));
    expect(await opens("karl")).toBe(200);
    const { body } = await view("karl");
    expect(body.data.messages.map(({ id }: any) => id).sort()).toEqual([
      CHAT,
      INTERNAL_CHAT,
    ]);
  });

  it("is run by its office, with people of its own only", async () => {
    await take();
    for (const other of ["karl", "dora", "hanna"] as const) {
      expect((await change({}, other)).status).toBe(403);
    }
    // The company of the project or a third one named in the tab.
    expect((await change({}, "dora", { company: undefined })).status).toBe(404);
    expect((await withPeople("dirk")).status).toBe(400);
    const saved = await change({
      projectNumber: "P-7",
      costCentre: "4711",
      userIds: [PEOPLE.karl],
    });
    expect(saved.body.data.projects[0]).toMatchObject({
      projectNumber: "P-7",
      costCentre: "4711",
      people: [PEOPLE.karl],
    });
    // The customer in person needs no place in the list.
    await withPeople("karl", "kira");
    expect(await opens("kira")).toBe(200);
  });

  it("ends from either side, at once", async () => {
    await take();
    await withPeople("karl");
    as("hanna");
    const ended = await call(
      routes.guest,
      { id: PROJECTS.holz, guestId: String(link()._id) },
      { method: "PATCH", body: { action: "end" } }
    );
    expect(ended.status).toBe(200);
    expect(await opens("karl")).toBe(403);
    expect((await view("karl")).status).toBe(403);
    expect((await mine("zita")).body.data.projects).toEqual([]);
    // It stays the project of Kira, who can take it again.
    expect(await opens("kira")).toBe(200);
    expect((await take()).status).toBe(201);
    await withPeople("karl");
    as("zita");
    const left = await call(
      routes.project,
      { projectId: String(link()._id) },
      { method: "DELETE", company: ZAUN }
    );
    expect(left.status).toBe(200);
    expect(await opens("karl")).toBe(403);
  });

  it("is over when the project gets another customer", async () => {
    await take();
    await withPeople("karl");
    as("hanna");
    const saved = await call(
      routes.submit,
      { id: PROJECTS.holz },
      { method: "PUT", body: { emailAddress: "neu@example.com" } }
    );
    expect(saved.status).toBe(200);
    expect(get("Submit", PROJECTS.holz)!.emailAddress).toBe("neu@example.com");
    expect(link().state).toBe("ended");
    expect(await opens("karl")).toBe(403);
    expect(await opens("kira")).toBe(403);
  });

  it("ends for a person who leaves the company", async () => {
    await take();
    await withPeople("karl");
    as("zita");
    const { status } = await call(
      routes.person,
      { id: PEOPLE.karl },
      { method: "DELETE", company: ZAUN }
    );
    expect(status).toBe(200);
    expect(await opens("karl")).toBe(403);
  });

  it("needs the function, and an open company on the other side", async () => {
    await take();
    setState(HOLZ, "closed");
    expect((await mine("zita")).body.data.projects).toEqual([]);
    expect((await withPeople("karl")).status).toBe(409);
    await switchOn(ZAUN, { companies: {} });
    expect((await mine("zita")).status).toBe(404);
  });
});

describe("agreeing", () => {
  it("takes one person as long as the company has no rule", async () => {
    putOffer(500_000);
    await take();
    await withPeople("karl");
    expect((await accept("karl")).body.data.isWaiting).toBeUndefined();
    expect(isAccepted()).toBe(true);
  });

  it("is for nobody outside", async () => {
    putOffer(500_000);
    await take();
    for (const other of ["zita", "karl", "dora"] as const) {
      expect((await accept(other)).status).toBe(403);
    }
    expect(isAccepted()).toBe(false);
  });

  it("takes two people from the amount of the rule on", async () => {
    await rule(5_000);
    putOffer(500_000);
    await take();
    await withPeople("karl");
    const first = await accept("kira");
    expect(first.body.data.isWaiting).toBe(true);
    // Twice the same person is still one.
    expect((await accept("kira")).body.data.isWaiting).toBe(true);
    expect(isAccepted()).toBe(false);
    expect((await view("kira")).body.data.needs[0].kind).toBe("approval");
    expect((await view("karl")).body.data.needs[0].text).toContain(
      "zweite Person"
    );
    expect((await mine("zita")).body.data.projects[0].waiting).toBe(true);
    expect((await accept("karl")).status).toBe(200);
    expect(isAccepted()).toBe(true);
    expect((await mine("zita")).body.data.projects[0].waiting).toBe(false);
  });

  it("takes one person below the amount", async () => {
    await rule(5_001);
    putOffer(500_000);
    await take();
    await accept("kira");
    expect(isAccepted()).toBe(true);
  });

  it("forgets who left, and starts anew with a new version", async () => {
    await rule(1);
    putOffer(500_000);
    await take();
    await withPeople("karl");
    await accept("karl");
    await withPeople();
    expect((await accept("kira")).body.data.isWaiting).toBe(true);
    expect(isAccepted()).toBe(false);
    await withPeople("karl");
    putOffer(600_000, 2);
    // Of the version before.
    expect((await accept("karl")).status).toBe(409);
    expect((await accept("karl", { version: 2 })).body.data.isWaiting).toBe(
      true
    );
    expect(isAccepted()).toBe(false);
  });

  it("needs one person for a no", async () => {
    await rule(1);
    putOffer(500_000);
    await take();
    await withPeople("karl");
    await accept("kira");
    expect((await accept("karl", { accepted: false })).status).toBe(200);
    expect(get("Offer", OFFER)!.answer.accepted).toBe(false);
    expect(link().approvals).toEqual([]);
  });

  it("always takes two for extra work once there is a rule", async () => {
    await rule(1_000_000);
    putExtra();
    await take();
    await withPeople("karl");
    const first = await confirm("karl");
    expect(first.status).toBe(200);
    expect(first.body.data.services[0]).toMatchObject({
      confirmed: null,
      isMine: true,
    });
    expect(JSON.stringify(first.body)).not.toContain("12300");
    // Taken back and shown again: the first yes was for something else.
    get("ExtraService", EXTRA)!.sharedAt = new Date("2026-11-04T10:00:00Z");
    expect((await confirm("kira")).body.data.services[0].confirmed).toBeNull();
    expect(
      (await confirm("karl")).body.data.services[0].confirmed
    ).not.toBeNull();
  });

  it("also asks for two when they sign it: the second signature counts", async () => {
    await switchOn(HOLZ, { ...HOLZ_ON, signatures: {} });
    await rule(1);
    putExtra();
    await take();
    await withPeople("karl");
    const sign = async (person: Person) => {
      as(person);
      const about = { id: PROJECTS.holz };
      const query = { kind: "extraService", item: EXTRA };
      const path = `submits/${about.id}/signatures/sign?${new URLSearchParams(query)}`;
      const { hash } = (await call(routes.sign, about, { path })).body.data;
      return call(routes.sign, about, {
        body: {
          ...query,
          hash,
          place: "Linz",
          signatures: [
            {
              side: "customer",
              name: person,
              strokes: [[100, 100, 400, 200, 600, 120]],
            },
          ],
        },
      });
    };
    for (const person of ["karl", "karl"] as const) {
      expect((await sign(person)).body.data.isWaiting).toBe(true);
    }
    expect(get("ExtraService", EXTRA)!.confirmed).toBeFalsy();
    expect(all("SignedDocument")).toEqual([]);
    expect((await sign("kira")).status).toBe(201);
    expect(get("ExtraService", EXTRA)!.confirmed).toBeTruthy();
    expect(all("SignedDocument")[0].signatures[0].name).toBe("kira");
  });
});
