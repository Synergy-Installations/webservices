import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  type ShippedKey,
  shippedService,
  startServices,
} from "@com.synergy/frontend-backend-dashboard/services/shipped";
import { tradeKey } from "@com.synergy/frontend-backend-dashboard/services/capabilities";
import { askIn, type Asker, clickIn } from "../testing/areas";
import {
  createWorld,
  HOLZ,
  id,
  OTHER_PROJECT,
  type Person,
  PROJECT,
  type World,
} from "./dailyWorld";

/**
 * Offer, calendar, material, papers and evaluation of projects with
 * „Leistungen“, on the real routes, and the same with the assistant.
 */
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
const valuesRoute = () => import(`${API}/calculation-values/services/route`);
const offersRoute = () => import(`${API}/submits/[id]/offers/route`);
const materialRoute = () => import(`${API}/submits/[id]/material/route`);
const papersRoute = () => import(`${API}/submits/[id]/papers/route`);
const freeRoute = () => import(`${API}/montage/availability/route`);
const evaluationRoute = () => import(`${API}/evaluation/route`);
const fundingRoute = () => import(`${API}/funding/route`);

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 120_000);

const ON = {
  services: true,
  offers: true,
  dealers: true,
  materialList: true,
  workDocuments: true,
  evaluation: true,
  fundingInfo: true,
  bookingHold: true,
  complexityDuration: true,
  dashboardAssistant: true,
} as const;
const OFF = (({ services: _, ...rest }) => rest)(ON);

const on = (key: ShippedKey): Service => ({
  ...shippedService(key),
  isOn: true,
});

/** An answer to a question for a number. */
const number = (key: string, answer: number) => ({
  uid: `form-question-${key}`,
  questionKey: key,
  questionKind: "number",
  title: key,
  selected: { inputValue: String(answer), answer },
});

/** PROJECT is a Wärmepumpe with a Wallbox; the other one Photovoltaik. */
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON as any);
  await world.setSwitches(ON as any, HOLZ);
  world.put("CompanySetup", {
    _id: "setup-services",
    value: {
      services: [...startServices(), on("waermepumpe"), on("wallbox")],
    },
    version: 1,
  });
  const project = world.get("Submit", PROJECT)!;
  world.put("Submit", {
    ...project,
    _id: PROJECT,
    data: {
      ...project.data,
      technik: {
        title: "Technik",
        form: { heizlast: number("heizlast", 8), anzahl: number("anzahl", 2) },
      },
    },
    services: [
      { key: "waermepumpe", name: "Wärmepumpe" },
      { key: "wallbox", name: "Wallbox" },
    ],
  });
  // „preis“ also works on the projects.
  const preis = world.get("User", id(4))!;
  world.put("User", {
    ...preis,
    _id: id(4),
    accessRights: [...preis.accessRights, "all:submits", "submit:*"],
  });
  await world.forgetCaches();
});

const team = (n: number, name: string, ...trades: string[]) =>
  world.put("Team", {
    _id: id(n),
    name,
    active: true,
    capabilities: trades,
  });
const electric = tradeKey("elektroinstallation");
const heating = [tradeKey("hydraulik"), tradeKey("kaeltetechnik")];

/** What a tool says; throws if it refuses. */
async function ask(
  who: Asker,
  tool: string,
  input: Record<string, unknown> = {},
  submitId: string | null = PROJECT
) {
  const { isError, text, drafts } = await askIn(world, who, tool, input, {
    submitId,
  });
  if (isError) throw new Error(text);
  return { text, card: drafts[0] };
}

describe("an offer for several services", () => {
  const saveWallbox = async (who: Person) =>
    world.call(
      who,
      await valuesRoute(),
      {},
      {
        method: "PUT",
        body: {
          service: "wallbox",
          positions: [
            {
              id: "geraet",
              name: "Wallbox",
              group: "material",
              unit: "measure",
              cents: 500_00,
              hours: null,
              goods: null,
              usual: true,
            },
          ],
          provenance: {
            source: "Musterliste",
            assumed: false,
            asOf: "2026-01-02",
          },
        },
      }
    );

  it("starts with the size of each, and keeps them apart", async () => {
    const list = await world.call("preis", await offersRoute(), {
      id: PROJECT,
    });
    const { calculation } = list.body.data.start;
    expect(
      calculation.services.map(({ key, units, unit }: any) => [
        key,
        units,
        unit,
      ])
    ).toEqual([
      ["waermepumpe", 8, "kW"],
      ["wallbox", 2, "Stück"],
    ]);
    const made = await world.call(
      "preis",
      await offersRoute(),
      { id: PROJECT },
      { body: { from: "calculation", calculation } }
    );
    expect([made.status, made.body.error]).toEqual([201, undefined]);
    const { content } = made.body.data;
    expect(content.services).toEqual([
      { key: "waermepumpe", name: "Wärmepumpe" },
      { key: "wallbox", name: "Wallbox" },
    ]);
    expect(
      new Set(content.lines.map((line: any) => line.service ?? ""))
    ).toEqual(new Set(["waermepumpe", "wallbox"]));
    const { text } = await ask("preis", "angebote_lesen");
    expect(text).toContain('"leistung":"Wallbox"');
  });

  it("takes its prices from who may write prices, and no one else", async () => {
    expect((await saveWallbox("preis")).status).toBe(200);
    expect((await saveWallbox("otto")).status).toBe(403);
    expect((await saveWallbox("mario")).status).toBe(403);
    await world.setSwitches(OFF as any);
    expect((await saveWallbox("preis")).status).toBe(404);
  });

  it("is as ever while the function is off, and for Photovoltaik", async () => {
    const startOf = async (submitId: string) =>
      (await world.call("preis", await offersRoute(), { id: submitId })).body
        .data.start.calculation;
    expect(await startOf(OTHER_PROJECT)).not.toHaveProperty("services");
    await world.setSwitches(OFF as any);
    expect(await startOf(PROJECT)).not.toHaveProperty("services");
  });
});

describe("the calendar", () => {
  const look = async (query = "") =>
    (
      await world.call(
        "olga",
        await freeRoute(),
        {},
        { query: `?submitId=${PROJECT}${query}` }
      )
    ).body.data;

  it("adds up the services and says how", async () => {
    team(41, "Team Alles", electric, ...heating);
    const data = await look();
    // 24 + 8 × 1 hours and 2 + 2 × 4 hours are 42: six days of eight.
    expect(data.duration.days).toBe(6);
    expect(data.duration.lines).toEqual(
      expect.arrayContaining([
        "Wärmepumpe (8 kW): 32 Stunden",
        "Wallbox (2 Stück): 10 Stunden",
      ])
    );
    expect(data.isPowerMissing).toBe(false);
    expect(data.services.missing).toEqual([]);
  });

  it("offers no surcharges of a plant, and nothing that counts already", async () => {
    team(41, "Team Alles", electric, ...heating);
    const { duration } = await look();
    const factors = duration.options.map(
      ({ factor }: { factor: string }) => factor
    );
    expect(factors).toContain("dismantling");
    for (const none of ["roof", "steepRoof", "storage", "wallbox"]) {
      expect(factors).not.toContain(none);
    }
  });

  it("proposes two appointments when no team can do both", async () => {
    team(41, "Team Heizung", ...heating, electric);
    const half = await look();
    expect(half.services.split).toBeNull();
    team(41, "Team Heizung", ...heating);
    team(42, "Team Strom", electric);
    team(43, "Team Kälte", ...heating);
    const { text } = await ask("olga", "freie_tage");
    expect(text).toContain("dauerEntstehtAus");
    expect(text).toContain(
      '{"leistungen":["Wallbox"],"teams":["Team Strom"],"dauer":"2 Tage"}'
    );
    const part = await ask("olga", "freie_tage", { leistungen: ["wallbox"] });
    expect(part.text).toContain('"leistungen":["Wallbox"]');
    expect(part.text).toContain("Team Strom");
    await expect(
      ask("olga", "freie_tage", { leistungen: ["Dachdecken"] })
    ).rejects.toThrow("gibt es nicht");
  });

  it("books one part from a card of the assistant", async () => {
    team(42, "Team Strom", electric);
    const { text } = await ask("olga", "freie_tage", {
      leistungen: ["Wallbox"],
    });
    const beginn = /"beginn":"([\d-]+)"/.exec(text)?.[1];
    const { card } = await ask("olga", "termin_planen", {
      beginn,
      art: "fix",
      leistungen: ["Wallbox"],
      kunde_informieren: false,
    });
    expect(card.lines).toContainEqual({
      label: "Leistungen",
      value: "Wallbox",
    });
    const { status } = await clickIn(world, "olga", card);
    expect(status).toBeLessThan(300);
    const [booking] = world.list("Booking");
    expect(booking.serviceKeys).toEqual(["wallbox"]);
    // 10 hours: two days of eight.
    expect(booking.workingDays).toHaveLength(2);
  });
});

describe("the material list", () => {
  const read = async (who: Person) =>
    (await world.call(who, await materialRoute(), { id: PROJECT })).body.data;

  it("offers the office what is usual, and Monteure only the names", async () => {
    const office = await read("olga");
    expect(office.services.map(({ key }: any) => key)).toEqual([
      "waermepumpe",
      "wallbox",
    ]);
    expect(
      office.services[0].usual.map(({ name }: { name: string }) => name)
    ).toContain("Wärmepumpe");
    expect(JSON.stringify(office.services)).not.toMatch(/cents/i);
    expect((await read("mario")).services).toEqual([
      { key: "waermepumpe", name: "Wärmepumpe" },
      { key: "wallbox", name: "Wallbox" },
    ]);
    await world.setSwitches(OFF as any);
    expect(await read("olga")).not.toHaveProperty("services");
  });

  it("gets a line for one service from the assistant", async () => {
    const line = { bezeichnung: "Kabel", menge: 12, einheit: "metre" };
    const { card } = await ask("olga", "material_eintragen", {
      zeilen: [{ ...line, leistung: "Wallbox" }],
    });
    expect(card.lines).toContainEqual({
      label: "Kabel",
      value: "12 m, Wallbox",
    });
    expect((await clickIn(world, "olga", card)).status).toBeLessThan(300);
    expect((await read("olga")).lines).toMatchObject([
      { name: "Kabel", service: "wallbox" },
    ]);
    const { text } = await ask("olga", "material_lesen");
    expect(text).toContain('"leistung":"Wallbox"');
    await expect(
      ask(
        "olga",
        "material_eintragen",
        { zeilen: [{ ...line, leistung: "Wallbox" }] },
        OTHER_PROJECT
      )
    ).rejects.toThrow("keine Leistungen zugeordnet");
  });
});

describe("papers", () => {
  const start = async (submitId: string) => {
    const { status, body } = await world.call(
      "olga",
      await papersRoute(),
      { id: submitId },
      { body: { kind: "workInstruction" } }
    );
    expect([status, body.error]).toEqual([201, undefined]);
    return body.data;
  };

  it("remember the services they were started with", async () => {
    const paper = await start(PROJECT);
    expect(paper.services.map(({ key }: any) => key)).toEqual([
      "waermepumpe",
      "wallbox",
    ]);
    expect(
      Object.keys(paper.values).some((key) => key.startsWith("s-wallbox-"))
    ).toBe(true);
    const plain = await start(OTHER_PROJECT);
    expect(plain.services ?? []).toEqual([]);
  });
});

describe("the evaluation", () => {
  const today = new Date();
  const dayIn = (days: number) =>
    new Date(today.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const from = dayIn(-30);
  const to = dayIn(1);
  const look = async (query = "") =>
    world.call(
      "olga",
      await evaluationRoute(),
      {},
      { query: `?from=${from}&to=${to}${query}` }
    );

  it("compares services and shows one alone", async () => {
    const { body } = await look();
    expect(body.services.map(({ key }: any) => key).sort()).toEqual([
      "pv",
      "waermepumpe",
      "wallbox",
    ]);
    expect(
      body.data.some(({ key }: { key: string }) => key === "serviceCount")
    ).toBe(true);
    const one = await look("&service=wallbox");
    expect(JSON.stringify(one.body.data)).toContain("Dach Karl");
    expect(JSON.stringify(one.body.data)).not.toContain("Garage Müller");
    expect((await look("&service=dachdecken")).status).toBe(400);
    const { text } = await ask(
      "olga",
      "auswertung_lesen",
      {
        was: "auswertung",
        von: from,
        bis: to,
        leistung: "Wallbox",
      },
      null
    );
    expect(text).not.toContain("Garage Müller");
  });

  it("is as ever while the function is off", async () => {
    await world.setSwitches(OFF as any);
    const { body } = await look();
    expect(body).not.toHaveProperty("services");
    expect(
      body.data.some(({ key }: { key: string }) => key.startsWith("service"))
    ).toBe(false);
  });
});

describe("Förderungen", () => {
  it("name what fits the services, only while they are on", async () => {
    const offered = async () =>
      (await world.call("olga", await fundingRoute())).body.offered;
    expect(await offered()).toEqual(["heat-pump", "renovation", "tariff"]);
    await world.setSwitches(OFF as any);
    expect(await offered()).toBeUndefined();
  });
});
