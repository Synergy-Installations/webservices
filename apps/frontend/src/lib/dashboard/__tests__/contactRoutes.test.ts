import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answers,
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  OTHER_PROJECT,
  type Person,
  PROJECT,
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

const API = "../../../app/[locale]/api/dashboard/contacts";
const list = () => import(`${API}/route`);
const one = () => import(`${API}/[contactId]/route`);
const merge = () => import(`${API}/[contactId]/merge/route`);
const privacy = () => import(`${API}/[contactId]/privacy/route`);

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches({ contacts: true, offers: true, ownFields: true });
  await world.setSwitches({ contacts: true }, HOLZ);
});

const names = async (who: Person | [Person, string], query = "") => {
  const { status, body } = await world.call(who, await list(), {}, { query });
  expect(status).toBe(200);
  return body.data.contacts.map((contact: { name: string }) => contact.name);
};
const idOf = async (name: string): Promise<string> => {
  const { body } = await world.call("olga", await list());
  return body.data.contacts.find((c: { name: string }) => c.name === name)._id;
};

describe("Kontakte", () => {
  it("come out of the Anfragen, one for each e-mail address", async () => {
    world.put("Submit", {
      _id: id(14),
      title: "Zweites Dach",
      emailAddress: "KARL@example.com",
      data: answers({ name: "Karl Kunde", telephone: "0316 99 88 77" }),
      members: [],
      createdAt: new Date(),
    });
    // Nothing is known about who wants this: no contact.
    world.put("Submit", {
      _id: id(15),
      title: "Leer",
      data: {},
      members: [],
      createdAt: new Date(),
    });
    expect(await names("olga")).toEqual(["Karl Kunde", "Berta Müller"]);
    const karl = await world.call("olga", await one(), {
      contactId: await idOf("Karl Kunde"),
    });
    expect(karl.body.data.contact.phones).toEqual([
      "0664 123 45 67",
      "0316 99 88 77",
    ]);
    expect(
      karl.body.data.projects.map((p: { _id: string }) => p._id).sort()
    ).toEqual([PROJECT, id(14)]);
  });

  it("leave out the invented customer of the sample project", async () => {
    world.put("Submit", {
      _id: id(14),
      title: "Beispiel",
      emailAddress: "familie@example.com",
      data: answers({ name: "Familie Muster" }),
      members: [],
      isSample: true,
      createdAt: new Date(),
    });
    expect(await names("olga")).not.toContain("Familie Muster");
  });

  it("a new Anfrage finds its contact by itself", async () => {
    await names("olga");
    world.put("Submit", {
      _id: id(14),
      title: "Neu",
      emailAddress: "berta@example.com",
      data: {},
      members: [],
      createdAt: new Date(),
    });
    const { emitEvent } =
      await import("@com.synergy/frontend-backend-dashboard/platform/events");
    await world.in("synergie", () =>
      emitEvent("submitCreated", {
        submitId: id(14),
        byUserId: null,
        source: "funnel",
      })
    );
    expect(String(world.get("Submit", id(14))?.contactId)).toBe(
      await idOf("Berta Müller")
    );
  });

  it.each([
    [null, 401],
    ["petra", 403],
    ["preis", 403],
    ["mario", 403],
    ["karl", 403],
    ["fremd", 403],
    ["otto", 200],
    ["olga", 200],
  ] as [Person | null, number][])("%s gets %i", async (person, status) => {
    expect((await world.call(person, await list())).status).toBe(status);
    const contactId = await idOf("Karl Kunde");
    const answer = await world.call(person, await one(), { contactId });
    expect(answer.status).toBe(status);
  });

  it("stay in their company", async () => {
    expect(await names(["hanna", HOLZ])).toEqual(["Anton Müller"]);
    expect(await names("olga", "?q=Müller")).toEqual(["Berta Müller"]);
    const berta = await idOf("Berta Müller");
    const other = await world.call(["hanna", HOLZ], await one(), {
      contactId: berta,
    });
    expect(other.status).toBe(404);
    const [anton] = world
      .list("Contact")
      .filter((contact) => contact.tenantId === HOLZ);
    for (const route of [await one(), await privacy()]) {
      const answer = await world.call("olga", route, {
        contactId: String(anton._id),
      });
      expect(answer.status).toBe(404);
    }
    // Nor can one of another company go up in one of mine.
    const answer = await world.call(
      "olga",
      await merge(),
      { contactId: berta },
      { body: { others: [String(anton._id)] } }
    );
    expect(answer.status).toBe(409);
    expect(world.get("Contact", String(anton._id))?.mergedInto).toBeNull();
    expect(world.get("Submit", HOLZ_PROJECT)?.contactId).toEqual(anton._id);
  });

  it("are not there while the function is off", async () => {
    await world.setSwitches({});
    expect((await world.call("olga", await list())).status).toBe(404);
  });

  it("the list finds umlauts, typos and numbers", async () => {
    expect(await names("olga", "?q=mueller")).toEqual(["Berta Müller"]);
    expect(await names("olga", "?q=Müler")).toEqual(["Berta Müller"]);
    expect(await names("olga", "?q=0664123")).toEqual([
      "Karl Kunde",
      "Berta Müller",
    ]);
    expect(await names("olga", "?q=Huber")).toEqual([]);
    expect(await names("olga", "?q=.*")).toEqual([]);
  });

  it("prices only for who sees them", async () => {
    const contactId = await idOf("Karl Kunde");
    const seen = async (who: Person) =>
      (await world.call(who, await one(), { contactId })).body.data;
    expect((await seen("olga")).offers).toEqual([]);
    expect((await seen("otto")).offers).toBeNull();
    expect((await seen("otto")).invoices).toBeNull();
  });

  it("two people cannot have the same address", async () => {
    await names("olga");
    const answer = await world.call(
      "otto",
      await list(),
      {},
      { body: { lastName: "Neu", emails: ["karl@example.com"] } }
    );
    expect(answer.status).toBe(400);
    expect(answer.body.fields["emails.0"]).toContain("Karl Kunde");
  });
});

describe("two contacts that are one", () => {
  it("go together with their Anfragen, and apart again", async () => {
    const [karl, berta] = [
      await idOf("Karl Kunde"),
      await idOf("Berta Müller"),
    ];
    const together = await world.call(
      "otto",
      await merge(),
      { contactId: karl },
      { body: { others: [berta] } }
    );
    expect(together.status).toBe(200);
    expect(await names("olga")).toEqual(["Karl Kunde"]);
    expect(String(world.get("Submit", OTHER_PROJECT)?.contactId)).toBe(karl);
    expect(world.get("Contact", karl)?.emails).toEqual([
      "karl@example.com",
      "berta@example.com",
    ]);

    const apart = await world.call(
      "otto",
      await merge(),
      { contactId: karl },
      { body: { undo: berta } }
    );
    expect(apart.status).toBe(200);
    expect(await names("olga")).toEqual(["Karl Kunde", "Berta Müller"]);
    expect(String(world.get("Submit", OTHER_PROJECT)?.contactId)).toBe(berta);
    expect(world.get("Contact", karl)?.emails).toEqual(["karl@example.com"]);
    // The log says that it happened, not to whom.
    const log = JSON.stringify(
      world
        .list("AuditLog")
        .filter(({ entityType }) => entityType === "contact")
    );
    expect(log).toContain("Zusammengeführt");
    expect(log).not.toContain("Berta");
  });
});

describe("deleting a contact", () => {
  const invoice = () =>
    world.put("Invoice", {
      submitId: world.get("Submit", PROJECT)!._id,
      number: "R-1",
      issuedOn: "2026-05-01",
      release: { state: "released", version: 1, log: [] },
      content: {
        kind: "final",
        lines: [],
        deductions: [],
        tax: { kind: "vat", ratePercent: 20 },
      },
      createdAt: new Date(),
    });

  it("takes the Anfragen along, but not those with an invoice", async () => {
    const contactId = await idOf("Karl Kunde");
    world.put("Submit", {
      _id: id(14),
      title: "Zweites Dach",
      emailAddress: "karl@example.com",
      data: {},
      members: [],
      createdAt: new Date(),
    });
    await names("olga");
    invoice();
    const report = await world.call("otto", await privacy(), { contactId });
    expect(
      report.body.data.projects.map((p: { kept: unknown }) => !!p.kept).sort()
    ).toEqual([false, true]);
    expect(report.body.data.hasAccount).toBe(true);

    const refused = await world.call(
      "otto",
      await privacy(),
      { contactId },
      { method: "DELETE", body: { withProjects: true } }
    );
    expect(refused.status).toBe(403);
    const done = await world.call(
      "olga",
      await privacy(),
      { contactId },
      { method: "DELETE", body: { withProjects: true } }
    );
    expect(done.body.data).toMatchObject({
      deleted: 1,
      kept: [{ title: expect.stringContaining("Dach Karl") }],
    });
    expect(world.get("Submit", id(14))).toBeUndefined();
    expect(world.get("Submit", PROJECT)).toBeDefined();
    expect(world.list("Invoice")).toHaveLength(1);
    // Nothing of the person is left, and the project makes no new contact.
    expect(JSON.stringify(world.get("Contact", contactId))).not.toContain(
      "arl"
    );
    expect(await names("olga")).toEqual(["Berta Müller"]);
  });
});

describe("a list of contacts", () => {
  it("is stored only after the preview", async () => {
    await names("olga");
    const route = await import(`${API}/import/route`);
    const send = (who: Person, apply: boolean) =>
      world.call(
        who,
        route,
        {},
        {
          body: {
            kind: "file",
            content:
              "Name;E-Mail;Ort\nMax Neu;max@example.com;Wien\nKarl K;karl@example.com;Linz",
            mapping: { name: "Name", email: "E-Mail", city: "Ort" },
            apply,
          },
        }
      );
    expect((await send("karl", false)).status).toBe(403);
    const preview = await send("otto", false);
    expect(preview.body.data.applied).toBeNull();
    expect(world.list("Contact")).toHaveLength(2);
    const { body } = await send("otto", true);
    expect(body.data.applied).toMatchObject({ created: 1, added: 1 });
    expect(await names("olga")).toEqual([
      "Karl Kunde",
      "Berta Müller",
      "Max Neu",
    ]);
  });
});
