import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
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

const API = "../../../app/[locale]/api/dashboard";
let world: World;
beforeAll(async () => {
  world = await createWorld(["searchEntry"]);
}, 60_000);

const PUBLIC_CHAT = id(31);
const PRIVATE_CHAT = id(32);
const HOLZ_CHAT = id(33);
const PRIVATE_VAULT = id(35);
const PUBLIC_VAULT = id(36);
const now = new Date();

const message = (submitId: string, place: object, text: string, more = {}) =>
  world.put("Message", {
    submitId: oid(submitId),
    sentByUserId: oid(PEOPLE.olga._id),
    message: text,
    createdAt: now,
    ...place,
    ...more,
  });

beforeEach(async () => {
  await world.reset();
  const switches = {
    globalSearch: true,
    contacts: true,
    offers: true,
    projectClosing: true,
    invoiceDrafts: true,
    stepTasks: true,
  } as const;
  await world.setSwitches(switches);
  await world.setSwitches(switches, HOLZ);

  const chat = (_id: string, submitId: string, visibility: string, more = {}) =>
    world.put("Chat", {
      _id,
      submitId: oid(submitId),
      title: "Allgemein",
      visibility,
      members: [],
      createdAt: now,
      ...more,
    });
  chat(PUBLIC_CHAT, PROJECT, "public");
  chat(PRIVATE_CHAT, PROJECT, "private");
  chat(HOLZ_CHAT, HOLZ_PROJECT, "public", { tenantId: HOLZ });
  message(PROJECT, { chatId: oid(PUBLIC_CHAT) }, "Der Wechselrichter ist da");
  message(
    PROJECT,
    { chatId: oid(PRIVATE_CHAT) },
    "Wechselrichter zu teuer, intern klären"
  );
  message(
    HOLZ_PROJECT,
    { chatId: oid(HOLZ_CHAT) },
    "Wechselrichter für den Stall",
    { tenantId: HOLZ }
  );
  message(PROJECT, { chatId: oid(PUBLIC_CHAT) }, "Geheimwort Zebra", {
    deletedAt: now,
  });
  for (const [vaultId, visibility, name] of [
    [PUBLIC_VAULT, "public", "Lageplan.pdf"],
    [PRIVATE_VAULT, "private", "Lageplan-intern.pdf"],
  ]) {
    world.put("Vault", {
      _id: vaultId,
      submitId: oid(PROJECT),
      title: "Pläne",
      visibility,
      members: [],
      createdAt: now,
    });
    world.put("Asset", {
      submitId: oid(PROJECT),
      vaultId: oid(vaultId),
      createdByUserId: oid(PEOPLE.olga._id),
      asset: { name, createdAt: now },
    });
  }
  const priced = (submitId: string, number: string, more: object = {}) => {
    const doc = {
      submitId: oid(submitId),
      number,
      release: { state: "released", version: 1, log: [] },
      createdAt: now,
      updatedAt: now,
      ...more,
    };
    world.put("Offer", {
      ...doc,
      seriesId: oid(id(90)),
      content: { title: "Photovoltaik", kind: "offer", recipient: "" },
    });
    world.put("Invoice", {
      ...doc,
      content: { title: "Photovoltaik", kind: "final", recipient: "" },
    });
  };
  priced(PROJECT, "2026-007");
  priced(HOLZ_PROJECT, "2026-007", { tenantId: HOLZ });
  Object.assign(world.get("Step", STEP)!, {
    tasks: [{ id: "t1", title: "Zählerkasten öffnen", order: 1 }],
  });
});

const search = async (
  who: Person | null | [Person, string],
  query: string,
  kind = ""
) =>
  world.call(
    who,
    await import(`${API}/search/route`),
    {},
    { query: `?q=${encodeURIComponent(query)}&kind=${kind}` }
  );
const found = async (
  who: Person | [Person, string],
  query: string,
  kind = ""
): Promise<string[]> => {
  const { status, body } = await search(who, query, kind);
  expect(status).toBe(200);
  return body.data.hits.map(
    (hit: { kind: string; title: string; detail: string }) =>
      `${hit.kind}: ${hit.title}${hit.kind === "message" ? ` | ${hit.detail}` : ""}`
  );
};

describe("everybody finds only what they may see", () => {
  it("messages", async () => {
    const both = [
      "message: Allgemein · Dach Karl – Karl Kunde | Der Wechselrichter ist da",
      "message: Allgemein · Dach Karl – Karl Kunde | Wechselrichter zu teuer, intern klären",
    ];
    expect((await found("olga", "wechselrichter")).sort()).toEqual(both);
    expect((await found("otto", "wechselrichter")).sort()).toEqual(both);
    // Reads the Anfrage, but only what is public in it.
    expect(await found("mario", "wechselrichter")).toEqual([both[0]]);
    expect(await found("karl", "wechselrichter")).toEqual([both[0]]);
    // Not in this Anfrage at all.
    for (const person of ["petra", "preis", "fremd"] as const) {
      expect(await found(person, "wechselrichter"), person).toEqual([]);
    }
    // What was taken back is gone.
    expect(await found("olga", "zebra")).toEqual([]);
  });

  it("projects and customers", async () => {
    expect(await found("olga", "müller", "project")).toEqual([
      "project: Garage Müller – Berta Müller",
    ]);
    expect(await found("petra", "müller", "project")).toHaveLength(1);
    expect(await found("karl", "müller")).toEqual([]);
    expect(await found("mario", "müller")).toEqual([]);
    expect(await found("karl", "kunde")).toContain(
      "project: Dach Karl – Karl Kunde"
    );
    // The number of projects is nobody's business either.
    expect((await search("fremd", "müller")).body.data).toEqual({
      hits: [],
      isSimilar: false,
      pending: 0,
    });
  });

  it("steps and their tasks", async () => {
    const step = "step: Montage vorbereiten";
    expect(await found("olga", "Kalkulation prüfen", "step")).toEqual([
      "step: Kalkulation prüfen",
    ]);
    expect(await found("karl", "Kalkulation prüfen")).toEqual([]);
    expect(await found("mario", "Kalkulation prüfen")).toEqual([]);
    expect(await found("karl", "Montage")).toEqual([step]);
    // Tasks are never for the customer.
    expect(await found("mario", "Zählerkasten")).toEqual([step]);
    expect(await found("karl", "Zählerkasten")).toEqual([]);
  });

  it("files", async () => {
    expect((await found("otto", "lageplan")).sort()).toEqual([
      "file: Lageplan-intern.pdf",
      "file: Lageplan.pdf",
    ]);
    expect(await found("karl", "lageplan")).toEqual(["file: Lageplan.pdf"]);
    expect(await found("petra", "lageplan")).toEqual([]);
  });

  it("offers and invoices", async () => {
    expect(await found("olga", "2026-007")).toEqual([
      "offer: Angebot 2026-007",
      "invoice: Schlussrechnung 2026-007",
    ]);
    for (const person of ["otto", "mario", "karl"] as const) {
      expect(await found(person, "2026-007"), person).toEqual([]);
    }
    // Sees prices, but not this Anfrage.
    expect(await found("preis", "2026-007")).toEqual([]);
  });

  it("nothing of another company, in no direction", async () => {
    expect(await found(["hanna", HOLZ], "wechselrichter")).toEqual([
      "message: Allgemein · Stall Müller – Anton Müller | Wechselrichter für den Stall",
    ]);
    expect(await found(["hanna", HOLZ], "müller", "project")).toEqual([
      "project: Stall Müller – Anton Müller",
    ]);
    expect(await found(["hanna", HOLZ], "Karl")).toEqual([]);
    expect(await found("olga", "Stall")).toEqual([]);
    expect(await found("olga", "Balken")).toEqual([]);
    // The entries themselves belong to their company, too.
    expect(
      world
        .list("SearchEntry")
        .filter(({ submitId }) => String(submitId) === HOLZ_PROJECT)
        .every(({ tenantId }) => tenantId === HOLZ)
    ).toBe(true);
  });

  it("needs a login, the function and two letters", async () => {
    expect((await search(null, "dach")).status).toBe(401);
    expect((await search("olga", "d")).status).toBe(400);
    await world.setSwitches({});
    expect((await search("olga", "dach")).status).toBe(404);
  });
});

describe("what is found", () => {
  it("umlauts and one wrong letter do not matter", async () => {
    expect(await found("olga", "Mueller Garage", "project")).toHaveLength(1);
    const typo = await search("olga", "Grage", "project");
    expect(typo.body.data).toMatchObject({
      hits: [{ title: "Garage Müller – Berta Müller" }],
      isSimilar: true,
    });
  });

  it("the name of the project helps to find what is in it", async () => {
    expect(await found("olga", "Karl Montage", "step")).toEqual([
      "step: Montage vorbereiten",
    ]);
    // But alone it does not bring everything in it.
    expect(await found("olga", "Karl", "step")).toEqual([]);
    expect(await found("olga", "Karl Wechselrichter", "message")).toHaveLength(
      2
    );
  });

  it("what is changed over a route is found from then on", async () => {
    expect(await found("olga", "Carport")).toEqual([]);
    const route = await import(`${API}/submits/[id]/route`);
    const verb = "PATCH" in route ? "PATCH" : "PUT";
    const saved = await world.call(
      "olga",
      route,
      { id: OTHER_PROJECT },
      { method: verb, body: { title: "Carport Müller" } }
    );
    expect(saved.status).toBe(200);
    expect(await found("olga", "Carport", "project")).toEqual([
      "project: Carport Müller – Berta Müller",
    ]);
    expect(await found("olga", "Garage", "project")).toEqual([]);
  });

  it("rights that were taken away count at once", async () => {
    expect(await found("mario", "Montage")).toHaveLength(1);
    Object.assign(world.get("Submit", PROJECT)!, { members: [] });
    expect(await found("mario", "Montage")).toEqual([]);
  });
});
