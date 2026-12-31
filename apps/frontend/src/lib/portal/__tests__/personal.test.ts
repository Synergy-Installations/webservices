/** What a person sets for themselves, and the secret address of their calendar. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  as,
  asMember,
  call,
  clerkCalls,
  DACH,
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
  speaks,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.setConfig({ testTimeout: 60_000 });

const routes: Record<string, Record<string, unknown>> = {};
beforeAll(async () => {
  await openWorld();
  const api = "../../../app/[locale]/api";
  Object.assign(routes, {
    profile: await import(`${api}/dashboard/personal/profile/route`),
    link: await import(`${api}/dashboard/personal/calendar/route`),
    me: await import(`${api}/dashboard/me/route`),
    feed: await import(`${api}/personal-calendar/[token]/route`),
  });
}, 180_000);

const TEAM = id(71);
const CALENDAR = {
  companies: {},
  personalProfile: {},
  personalCalendar: {},
  stepTasks: {},
};

beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, CALENDAR);
  await switchOn(HOLZ, CALENDAR);
  await switchOn(DACH, CALENDAR);
});

const save = (person: Person, body: object) => {
  as(person);
  return call(routes.profile, {}, { method: "PUT", body });
};
const booking = (n: number, over: object) =>
  put("Booking", {
    _id: id(n),
    status: "confirmed",
    customerName: "Kundin Geheim",
    phone: "+43 1 2345",
    address: "Musterweg 1",
    startDate: "2099-03-02",
    endDate: "2099-03-03",
    workingDays: ["2099-03-02", "2099-03-03"],
    teamIds: [],
    ...over,
  });
const inHolz = (project: keyof typeof PROJECTS = "holz") => ({
  tenantId: HOLZ,
  inquiryId: get("Submit", PROJECTS[project])!._id,
});
const newLink = async (person: Person): Promise<string> => {
  as(person);
  const { status, body } = await call(routes.link, {}, { method: "POST" });
  expect(status).toBe(200);
  return body.data.link;
};
const feed = async (link: string) => {
  // A calendar program: nobody is logged in.
  as(null);
  const { status, body } = await call(routes.feed, {
    token: link.split("/").at(-1)!,
  });
  return { status, text: String(body).replace(/\r\n /g, "") };
};

describe("the own data", () => {
  it("changes only the person who asks, first at the login", async () => {
    const { status, body } = await save("dirk", {
      firstName: " Dirk ",
      lastName: "Neu",
      phone: "+43 660 1234567",
      userId: PEOPLE.dora,
      accessRights: ["all:*"],
    });
    expect(status).toBe(200);
    expect(body.data).toEqual({
      firstName: "Dirk",
      lastName: "Neu",
      phone: "+43 660 1234567",
      language: null,
    });
    expect(clerkCalls).toEqual([{ what: "updateUser", with: "clerk_dirk" }]);
    expect(get("User", PEOPLE.dirk)!.accessRights).toEqual([]);
    expect(get("User", PEOPLE.dora)!.lastName).toBe("Muster");
  });

  it("says what is wrong, and changes nothing then", async () => {
    const { status, body } = await save("dirk", {
      firstName: "",
      phone: "ruf an",
      language: "fr",
    });
    expect(status).toBe(400);
    expect(Object.keys(body.fields).sort()).toEqual([
      "firstName",
      "language",
      "phone",
    ]);
    expect(clerkCalls).toEqual([]);
    await switchOn(DACH, { companies: {} });
    expect((await save("dirk", { firstName: "Dirk" })).status).toBe(404);
    as(null);
    expect((await call(routes.profile)).status).toBe(401);
  });

  it("keeps the language for whoever shows the dashboard", async () => {
    await save("dirk", { language: "en" });
    // Nothing the login has to know.
    expect(clerkCalls).toEqual([]);
    expect((await call(routes.me)).body.data.language).toBe("en");
  });

  it("shows whoever chose none the language of their company", async () => {
    const languageOf = async (person: Person, company?: string) => {
      as(person);
      return (await call(routes.me, {}, { company })).body.data.language;
    };
    expect(await languageOf("dora", DACH)).toBe("de");
    speaks(DACH, "en");
    expect(await languageOf("dora", DACH)).toBe("en");
    await save("dora", { language: "de" });
    expect(await languageOf("dora", DACH)).toBe("de");
    // Another company; a customer keeps the language of the address.
    expect(await languageOf("hanna", HOLZ)).toBe("de");
    speaks(HOLZ, "en");
    expect(await languageOf("kira")).toBeUndefined();
  });
});

describe("the calendar of a person", () => {
  it("opens with the secret only, and with the newest one", async () => {
    const first = await newLink("dirk");
    expect(first).toMatch(/\/personal-calendar\/[\w-]{32}\.ics$/);
    expect((await feed(first)).text).toContain("BEGIN:VCALENDAR");
    expect((await feed("x/abc.ics")).status).toBe(404);
    expect((await feed(`x/${"a".repeat(32)}.ics`)).status).toBe(404);

    const second = await newLink("dirk");
    expect((await feed(first)).status).toBe(404);
    expect((await feed(second)).status).toBe(200);
    as("dirk");
    const off = await call(routes.link, {}, { method: "DELETE" });
    expect(off.body.data.link).toBeNull();
    expect((await feed(second)).status).toBe(404);
  });

  it("has what the person takes part in, at every company", async () => {
    booking(81, { ...inHolz(), teamIds: [get("Submit", PROJECTS.holz)!._id] });
    booking(82, { ...inHolz("holzOther"), customerName: "Kunde Fremd" });
    const link = await newLink("dirk");
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");

    // As a guest: which company comes, but nothing about its customer.
    const { members } = get("Submit", PROJECTS.holz)!;
    members.push(asMember("dirk", ["read"]));
    const guest = (await feed(link)).text;
    expect(guest).toContain("SUMMARY:Montage: Holz Muster");
    expect(guest).toContain("Musterweg 1");
    for (const secret of ["Geheim", "2345", "Fremd"]) {
      expect(guest).not.toContain(secret);
    }
    // Out again: gone at the next look.
    members.pop();
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");
  });

  it("has the appointments of the own team with all details", async () => {
    put("Team", { _id: TEAM, tenantId: DACH, name: "Team A", active: true });
    booking(83, {
      tenantId: DACH,
      inquiryId: get("Submit", PROJECTS.dach)!._id,
      teamIds: [get("Team", TEAM)!._id],
    });
    joinCompany(DACH, "karl");
    const link = await newLink("karl");
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");
    const member = joinCompany(DACH, "karl");
    get("CompanyMember", member)!.montageTeamId = get("Team", TEAM)!._id;
    const text = (await feed(link)).text;
    expect(text).toContain("Montage: Kundin Geheim");
    expect(text).toContain("+43 1 2345");
  });

  it("goes by the confirmed address of a customer", async () => {
    booking(84, inHolz());
    const link = await newLink("kira");
    expect((await feed(link)).text).toContain("Montage: Holz Muster");
    get("User", PEOPLE.kira)!.verifications.emailAddress = false;
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");
  });

  it("shows own steps with a day", async () => {
    const step = {
      tenantId: HOLZ,
      submitId: get("Submit", PROJECTS.holz)!._id,
      title: "Gerüst bestellen",
      dueDate: "2099-02-01",
      assigneeId: get("User", PEOPLE.hanna)!._id,
    };
    put("Step", {
      ...step,
      _id: id(85),
      members: [asMember("hanna", ["read"])],
    });
    // Not in the step any more.
    put("Step", { ...step, _id: id(86), title: "Alt", members: [] });
    const { text } = await feed(await newLink("hanna"));
    expect(text).toContain("SUMMARY:Fällig: Gerüst bestellen");
    expect(text).not.toContain("Alt");
  });

  it("leaves out companies without the function, and closed ones", async () => {
    booking(87, inHolz());
    const link = await newLink("kira");
    await switchOn(HOLZ, { companies: {} });
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");
    await switchOn(HOLZ, CALENDAR);
    expect((await feed(link)).text).toContain("BEGIN:VEVENT");
    setState(HOLZ, "closed");
    expect((await feed(link)).text).not.toContain("BEGIN:VEVENT");
  });
});
