import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  SHIPPED_KEYS,
  shippedService,
  startServices,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";
import { askIn, type Asker, clickIn, doneIn } from "../testing/areas";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  oid,
  OTHER_PROJECT,
  type Person,
  PROJECT,
  STEP,
  type World,
} from "./dailyWorld";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 60_000 });

const API = "../../../app/[locale]/api/dashboard";
const setupRoute = () => import(`${API}/settings/setup/[part]/route`);
const servicesRoute = () => import(`${API}/services/route`);
const projectRoute = () => import(`${API}/submits/[id]/services/route`);
const questionnaireRoute = () => import(`${API}/services/questionnaire/route`);
const picturesRoute = () => import(`${API}/services/pictures/route`);
const pictureRoute = () => import(`${API}/services/pictures/[id]/route`);
const manualRoute = () => import(`${API}/submits/manual/route`);
const submitRoute = () => import(`${API}/submits/[id]/route`);

const HANNA: [Person, string] = ["hanna", HOLZ];
let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 120_000);

const ON = {
  services: true,
  questionnaires: true,
  manualSubmit: true,
  stepTasks: true,
  dashboardAssistant: true,
} as const;
const OFF = (({ services: _, ...rest }) => rest)(ON);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

/** Saves „Leistungen“ like the page. */
async function save(
  services: Service[],
  who: Person | [Person, string] = "olga"
) {
  const { body } = await world.call(who, await setupRoute(), {
    part: "services",
  });
  return world.call(
    who,
    await setupRoute(),
    { part: "services" },
    {
      method: "PUT",
      body: { value: { services }, version: body.data.version },
    }
  );
}
const on = (key: (typeof SHIPPED_KEYS)[number]): Service => ({
  ...shippedService(key),
  isOn: true,
});
const offer = (...keys: (typeof SHIPPED_KEYS)[number][]) =>
  save([...startServices(), ...keys.map(on)]);

const stepsOf = (submitId: string) =>
  world
    .list("Step")
    .filter((step) => String(step.submitId) === submitId)
    .sort((a, b) => a.order - b.order);
const titlesOf = (submitId: string) =>
  stepsOf(submitId).map(({ title }) => title);

const create = async (body: object): Promise<string> => {
  const answer = await world.call(
    "olga",
    await manualRoute(),
    {},
    {
      body: {
        lastName: "Beispiel",
        source: "phone",
        ...body,
      },
    }
  );
  expect([answer.status, answer.body.error]).toEqual([201, undefined]);
  return answer.body.data._id;
};
const choose = async (
  who: Person | [Person, string],
  keys: string[],
  stepKeys: string[] = [],
  id = PROJECT
) =>
  world.call(
    who,
    await projectRoute(),
    { id },
    { method: "PUT", body: { keys, stepKeys } }
  );
const look = async (
  who: Person | [Person, string],
  keys: string[] = [],
  id = PROJECT
) =>
  world.call(
    who,
    await projectRoute(),
    { id },
    { query: keys.length ? `?keys=${keys.join(",")}` : "" }
  );

describe("while „Leistungen“ is switched off", () => {
  beforeEach(() => world.setSwitches(OFF));

  it("nothing of it answers", async () => {
    const answers = [
      await world.call("olga", await servicesRoute()),
      await world.call("olga", await setupRoute(), { part: "services" }),
      await look("olga"),
      await choose("olga", ["pv"]),
      await world.call(
        "olga",
        await questionnaireRoute(),
        {},
        { body: { name: "Strom", keys: ["pv"] } }
      ),
    ];
    expect(answers.map(({ status }) => status >= 400)).toEqual(
      answers.map(() => true)
    );
    expect(world.get("Submit", PROJECT)!.services).toBeUndefined();
  });

  it("a new Anfrage knows nothing of it", async () => {
    const id = await create({ serviceKeys: ["pv"] });
    expect(world.get("Submit", id)!.services ?? []).toEqual([]);
    expect(stepsOf(id).some((step) => step.serviceKeys?.length)).toBe(false);
  });
});

describe("a new Anfrage", () => {
  it.each([[[]], [["Paneele"]], [["Paneele", "Speicher"]]])(
    "for PV has the same steps before and after switching it on (%j)",
    async (parts) => {
      await world.setSwitches(OFF);
      const before = await create({ services: parts });
      await world.setSwitches(ON);
      const silent = await create({ services: parts });
      const chosen = await create({ services: parts, serviceKeys: ["pv"] });
      const plain = (id: string) =>
        stepsOf(id).map(({ title, tasks, order, visibility }) => ({
          title,
          order,
          visibility,
          tasks: (tasks ?? []).map((task: any) => [
            task.title,
            !!task.needsPhoto,
          ]),
        }));
      expect(plain(silent)).toEqual(plain(before));
      if (parts.length) {
        expect(plain(before).length).toBeGreaterThan(5);
        expect(plain(before).some(({ tasks }) => tasks.length)).toBe(true);
        expect(plain(chosen)).toEqual(plain(before));
      }
      expect(world.get("Submit", silent)!.services ?? []).toEqual([]);
      expect(world.get("Submit", chosen)!.services).toEqual([
        { key: "pv", name: "Photovoltaik" },
      ]);
    }
  );

  it("for two services has each step once, and says what it is for", async () => {
    await offer("waermepumpe", "wallbox");
    const id = await create({ serviceKeys: ["waermepumpe", "wallbox"] });
    const titles = titlesOf(id);
    expect(titles.length).toBeGreaterThan(8);
    expect(new Set(titles).size).toBe(titles.length);
    const step = (title: string) =>
      stepsOf(id).find((entry) => entry.title === title);
    expect(step("Wallbox montieren")?.serviceKeys).toEqual(["wallbox"]);
    expect(step("Wärmepumpe montieren")?.serviceKeys).toEqual(["waermepumpe"]);
    expect(
      stepsOf(id).some(({ serviceKeys }) => serviceKeys?.length === 2)
    ).toBe(true);
  });

  it("does not take a service that is not there", async () => {
    const id = await create({ serviceKeys: ["dachdecken"] });
    expect(world.get("Submit", id)!.services ?? []).toEqual([]);
  });
});

describe("the services of a project", () => {
  beforeEach(() => offer("waermepumpe", "wallbox"));

  it("bring only the steps that are missing, and take none away", async () => {
    const pv = await look("olga", ["pv"]);
    expect(pv.body.data).toMatchObject({
      services: [],
      assumed: ["pv"],
      mayChange: true,
    });
    const proposed = (answer: any): string[] =>
      answer.body.data.steps
        .filter((step: any) => step.proposed)
        .map((step: any) => step.key);
    expect((await choose("olga", ["pv"], proposed(pv))).status).toBe(200);
    const before = titlesOf(PROJECT);

    const both = await look("olga", ["pv", "wallbox"]);
    const titles = both.body.data.steps.map((step: any) => step.title);
    expect(titles).toContain("Wallbox montieren");
    expect(titles.filter((title: string) => before.includes(title))).toEqual(
      []
    );
    expect(
      (await choose("olga", ["pv", "wallbox"], proposed(both))).status
    ).toBe(200);
    const after = titlesOf(PROJECT);
    expect(after).toEqual(expect.arrayContaining(before));
    expect(new Set(after).size).toBe(after.length);

    // The same once more: nothing twice.
    await choose("olga", ["pv", "wallbox"], proposed(both));
    expect(titlesOf(PROJECT).length).toBe(after.length);

    // Taken away again: every step stays, and forgets what it was for.
    await choose("olga", ["pv"]);
    expect(titlesOf(PROJECT).length).toBe(after.length);
    expect(
      stepsOf(PROJECT).some(({ serviceKeys }) =>
        serviceKeys?.includes("wallbox")
      )
    ).toBe(false);
    expect(world.get("Step", STEP)).toBeTruthy();
  });

  it("keep the name they had, also when the service is renamed", async () => {
    await choose("olga", ["wallbox"]);
    await save([...startServices(), { ...on("wallbox"), name: "Ladestation" }]);
    const { body } = await look("olga");
    expect(body.data.services).toEqual([{ key: "wallbox", name: "Wallbox" }]);
  });

  it("are for the office, and only in the own company", async () => {
    const seen = [];
    const changed = [];
    for (const who of [
      "olga",
      "otto",
      "petra",
      "preis",
      "mario",
      "karl",
      "fremd",
      HANNA,
    ] as Asker[]) {
      const name = [who].flat()[0];
      if ((await look(who)).status === 200) seen.push(name);
      if ((await choose(who, ["wallbox"])).status === 200) changed.push(name);
    }
    expect(seen).toEqual(["olga", "otto"]);
    // Otto reads it all, but takes no part in this project.
    expect(changed).toEqual(["olga"]);
    // Petra's own one, and Hanna's with what her company offers.
    expect((await choose("petra", ["pv"], [], OTHER_PROJECT)).status).toBe(200);
    expect((await choose(HANNA, ["wallbox"], [], HOLZ_PROJECT)).status).toBe(
      400
    );
    expect((await choose(HANNA, ["pv"], [], HOLZ_PROJECT)).status).toBe(200);
  });

  it("are written down", async () => {
    await choose("olga", ["pv", "wallbox"]);
    expect(
      world
        .list("AuditLog")
        .flatMap(({ changes }) => changes)
        .map(({ after }) => after)
    ).toContain("Photovoltaik, Wallbox");
  });

  it("show the size of the job, where somebody said it", async () => {
    await choose("olga", ["wallbox"]);
    world.get("Submit", PROJECT)!.data.laden = {
      title: "Laden",
      form: {
        anzahl: {
          uid: "form-question-anzahl",
          questionKey: "anzahl",
          questionKind: "number",
          title: "Wie viele?",
          selected: { inputValue: "2", answer: 2 },
        },
      },
    };
    const { body } = await world.call("olga", await submitRoute(), {
      id: PROJECT,
    });
    expect(body.data.services).toEqual([{ key: "wallbox", name: "Wallbox" }]);
    expect(body.data.measures).toEqual([{ label: "Anzahl", text: "2 Stück" }]);
  });
});

describe("an appointment", () => {
  const sizesSeen = async () => {
    const calendar = await world.call(
      "olga",
      await import(`${API}/montage/calendar/route`),
      {},
      { query: "?from=2027-03-01&to=2027-03-31" }
    );
    const own = await world.call(
      "olga",
      await import(`${API}/submits/[id]/booking/route`),
      { id: PROJECT }
    );
    return [calendar.body.data.bookings[0].size, own.body.data.size];
  };

  it("says what it is about, unless it is Photovoltaik", async () => {
    await offer("wallbox");
    world.put("Booking", {
      inquiryId: oid(PROJECT),
      teamIds: [oid(id(40))],
      startDate: "2027-03-02",
      endDate: "2027-03-02",
      workingDays: ["2027-03-02"],
      status: "confirmed",
      kWp: 0,
      components: [],
    });
    expect(await sizesSeen()).toEqual([undefined, undefined]);
    await choose("olga", ["wallbox"]);
    expect(await sizesSeen()).toEqual(["Wallbox", "Wallbox"]);
    await choose("olga", ["pv", "wallbox"]);
    expect(await sizesSeen()).toEqual([undefined, undefined]);
    await choose("olga", ["wallbox"]);
    await world.setSwitches(OFF);
    expect(await sizesSeen()).toEqual([undefined, undefined]);
  });
});

describe("the page „Leistungen“", () => {
  it("is for administrators, each in their own company", async () => {
    for (const who of ["otto", "petra", "preis", "mario", "karl", "fremd"]) {
      const answer = await world.call(who as Person, await setupRoute(), {
        part: "services",
      });
      expect([who, answer.status]).toEqual([who, 403]);
    }
    expect((await save([on("klima")], HANNA)).status).toBe(200);
    const own = await world.call("olga", await servicesRoute());
    expect(own.body.data.map(({ key }: any) => key)).toEqual(["pv"]);
    const theirs = await world.call(HANNA, await servicesRoute());
    expect(theirs.body.data.map(({ key }: any) => key)).toEqual(["klima"]);
  });

  it("does not delete what projects have, but switches it off", async () => {
    await offer("wallbox");
    await choose("olga", ["wallbox"]);
    const refused = await save(startServices());
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain("gehört zu einem Projekt");

    const off = await save([...startServices(), shippedService("wallbox")]);
    expect(off.status).toBe(200);
    // Not offered any more, but the project keeps it.
    const other = await look("olga", [], OTHER_PROJECT);
    expect(other.body.data.choices.map(({ key }: any) => key)).toEqual(["pv"]);
    const mine = await look("olga");
    expect(mine.body.data.services).toHaveLength(1);

    await choose("olga", []);
    expect((await save(startServices())).status).toBe(200);
  });

  it("does not count projects of another company", async () => {
    await save([...startServices(), on("wallbox")], HANNA);
    world.get("Submit", HOLZ_PROJECT)!.services = [
      { key: "wallbox", name: "Wallbox" },
    ];
    await offer("wallbox");
    expect((await save(startServices())).status).toBe(200);
    expect((await save(startServices(), HANNA)).status).toBe(400);
  });
});

describe("one questionnaire for several services", () => {
  it("is a draft that first asks what somebody needs", async () => {
    await offer("waermepumpe", "klima");
    const make = async (who: Person | [Person, string], keys: string[]) =>
      world.call(
        who,
        await questionnaireRoute(),
        {},
        { body: { name: "Anfrage", keys } }
      );
    const { status, body } = await make("olga", ["pv", "waermepumpe", "klima"]);
    expect(status).toBe(201);
    const [first] = body.data.draft.pages;
    expect(first.questions[0]).toMatchObject({
      key: "leistungen",
      options: [
        expect.objectContaining({ label: "Photovoltaik" }),
        expect.objectContaining({ label: "Wärmepumpe" }),
        expect.objectContaining({ label: "Klimaanlage" }),
      ],
    });
    expect((await make("olga", ["nichts"])).status).toBe(400);
    expect((await make("otto", ["pv"])).status).toBe(403);
    expect((await make(HANNA, ["klima"])).status).toBe(400);
  });
});

describe("example pictures", () => {
  const PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3,
  ]);
  const upload = async (who: Person | [Person, string], bytes: Buffer) => {
    const { NextRequest } = await import("next/server");
    const { state } = await import("./dailyWorld");
    const [person, company] = Array.isArray(who) ? who : [who, "synergie"];
    state.userId = `clerk_${person}`;
    const { POST } = await picturesRoute();
    const answer = await POST(
      new NextRequest("https://synergie.cc/at-AT/api/dashboard/x?name=a.png", {
        method: "POST",
        headers: { host: "synergie.cc", "x-company": company },
        body: new Uint8Array(bytes),
      }),
      { params: { locale: "at-AT" } }
    );
    return { status: answer.status, body: await answer.json() };
  };

  it("come from administrators and are seen in the own company", async () => {
    const { status, body } = await upload("olga", PNG);
    expect(status).toBe(201);
    const { id } = body.data;
    for (const who of ["karl", "mario"] as Person[]) {
      const shown = await world.call(who, await pictureRoute(), { id });
      expect(shown.status).toBe(200);
      expect(shown.response.headers.get("content-type")).toBe("image/png");
    }
    expect((await world.call(HANNA, await pictureRoute(), { id })).status).toBe(
      404
    );
    expect((await world.call(null, await pictureRoute(), { id })).status).toBe(
      401
    );
    expect((await upload("otto", PNG)).status).toBe(403);
    expect((await upload("olga", Buffer.from("<svg/>"))).status).toBe(400);
  });
});

describe("the assistant", () => {
  it("makes a service, and a project gets it", async () => {
    await doneIn(world, "olga", "einrichtung_aendern", {
      teil: "leistungen",
      inhalt: {
        anfang: "new:klima",
        name: "Klimaanlage am Dach",
        isOn: true,
        duration: { people: 3 },
      },
    });
    const stored = world.get("CompanySetup", "setup-services")!.value
      .services[1];
    expect(stored).toMatchObject({
      key: "klimaanlage-am-dach",
      origin: "klima",
      duration: { baseHours: 4, people: 3 },
    });
    expect(stored.requirements.length).toBeGreaterThan(3);

    await doneIn(world, "olga", "leistungen_zuordnen", {
      anfrage: PROJECT,
      dazu: ["klimaanlage am dach"],
    });
    expect(world.get("Submit", PROJECT)!.services).toEqual([
      { key: "klimaanlage-am-dach", name: "Klimaanlage am Dach" },
    ]);
    expect(titlesOf(PROJECT)).toContain("Klimaanlage montieren");
    const overview = await askIn(world, "olga", "projekt_ueberblick", {
      anfrage: PROJECT,
    });
    expect(overview.text).toContain("Klimaanlage am Dach");

    const gone = await askIn(world, "olga", "einrichtung_aendern", {
      teil: "leistungen",
      eintrag: "klimaanlage-am-dach",
      entfernen: true,
    });
    expect([gone.isError, gone.drafts]).toEqual([true, []]);
    expect(gone.text).toContain("gehört zu einem Projekt");
  });

  it("takes a service along into a new Anfrage", async () => {
    await offer("wallbox");
    const { drafts } = await askIn(world, "olga", "anfrage_anlegen", {
      nachname: "Beispiel",
      herkunft: "phone",
      worum_geht_es: ["Wallbox"],
    });
    const { status, body } = await clickIn(world, "olga", drafts[0]);
    expect(status).toBe(201);
    expect(world.get("Submit", body.data._id)!.services).toEqual([
      { key: "wallbox", name: "Wallbox" },
    ]);
    const unknown = await askIn(world, "olga", "anfrage_anlegen", {
      nachname: "Beispiel",
      herkunft: "phone",
      worum_geht_es: ["Pool"],
    });
    expect(unknown.text).toContain("Es gibt: Photovoltaik, Wallbox.");
  });
});
