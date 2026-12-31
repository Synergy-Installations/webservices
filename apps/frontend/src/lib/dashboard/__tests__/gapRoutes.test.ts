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

/**
 * Smaller things of every day on their real routes: the Abschlussmappe as one
 * file, who opened which file, the files of deleted messages, closed projects
 * and the size of the plant in the planning.
 */
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/companyPdf",
  () => ({ companyPdf: async () => Buffer.from("INHALT") })
);
const { missing } = vi.hoisted(() => ({ missing: new Set<string>() }));
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/storage/storedFiles",
  () => ({
    fetchStoredFile: async (path: string) =>
      missing.has(path)
        ? new Response("", { status: 404 })
        : new Response(`Inhalt von ${path.split("/").pop()}`),
    signedFileUrl: async () => null,
  })
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard";
type Who = Person | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const ON = {
  handoverFolder: true,
  fileLog: true,
  messageDelete: true,
  projectClosing: true,
} as const;
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
  missing.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const pathOf = (name: string, project = PROJECT) =>
  `/user-upload/dashboard/${project}/synergy-upload-1a-${name}`;
const fileOf = (name: string, project = PROJECT) => ({
  name,
  filePath: pathOf(name, project),
  type: "application/pdf",
});

describe("the Abschlussmappe as one file", () => {
  const load = async (who: Who, project = PROJECT) =>
    world.call(who, await import(`${API}/submits/[id]/handover/zip/route`), {
      id: project,
    });
  /** Nothing in it is compressed, so names and contents can be read. */
  const opened = async ({ response }: { response: Response }) => {
    const text = new TextDecoder().decode(await response.arrayBuffer());
    return {
      text,
      // Each file is listed once more at the end.
      count: text.split("PK\u0001\u0002").length - 1,
    };
  };
  const folder = (isReleased: boolean) => {
    const step = world.get("Step", STEP)!;
    step.assets = [fileOf("Plan.pdf"), fileOf("Prüfbericht.pdf")];
    world.put("HandoverFolder", {
      submitId: oid(PROJECT),
      items: step.assets.map(({ filePath }: { filePath: string }) => ({
        group: "plans",
        filePath,
      })),
      revision: 1,
      release: {
        state: isReleased ? "released" : "draft",
        version: 1,
        released: isReleased
          ? { userId: "u", name: "Olga", at: new Date() }
          : null,
      },
    });
  };

  it("holds the cover and every file the office put in", async () => {
    folder(false);
    const answer = await load("olga");
    expect(answer.status).toBe(200);
    expect(answer.response.headers.get("content-type")).toBe("application/zip");
    const { text, count } = await opened(answer);
    expect(count).toBe(3);
    expect(text).toContain("INHALT");
    expect(text).toContain("Inhalt von synergy-upload-1a-Plan.pdf");
    expect(text).toContain("Inhalt von synergy-upload-1a-Prüfbericht.pdf");
    const log = world.list("FileAccess");
    expect(log.map(({ kind, action }) => [kind, action])).toEqual([
      ["handover", "download"],
      ["handover", "download"],
    ]);
  });

  it("is for the customer only what was released", async () => {
    folder(false);
    expect((await load("karl")).status).toBe(404);
    world.list("HandoverFolder")[0].release = {
      state: "released",
      version: 1,
      released: { userId: "u", name: "Olga", at: new Date() },
    };
    expect((await opened(await load("karl"))).count).toBe(3);
  });

  it("is not for strangers, the crew or another company", async () => {
    folder(true);
    for (const who of [
      "fremd",
      "mario",
      "petra",
      ["hanna", HOLZ],
    ] satisfies Who[]) {
      expect((await load(who)).status, String(who)).toBeGreaterThan(399);
    }
    expect(world.list("FileAccess")).toEqual([]);
  });

  it("says in the file itself what could not be loaded", async () => {
    folder(true);
    missing.add(pathOf("Plan.pdf"));
    const { text, count } = await opened(await load("karl"));
    expect(count).toBe(3);
    expect(text).toContain("Es fehlt etwas.txt");
    expect(text).not.toContain("Inhalt von synergy-upload-1a-Plan.pdf");
    expect(world.list("FileAccess")).toHaveLength(1);
  });

  it("does not exist while the function is off", async () => {
    folder(true);
    await world.setSwitches({ fileLog: true });
    expect((await load("olga")).status).toBe(404);
  });
});

describe("who opened which file", () => {
  const load = async (who: Who, query = "") =>
    world.call(
      who,
      await import(`${API}/admin/fileAccess/route`),
      {},
      { query }
    );
  const entry = (n: number, more: object = {}) =>
    world.put("FileAccess", {
      _id: id(900 + n),
      submitId: oid(PROJECT),
      dbUserId: oid(PEOPLE.karl._id),
      kind: "step",
      itemId: oid(STEP),
      filePath: pathOf(`Plan ${n}.pdf`),
      fileName: `Plan ${n}.pdf`,
      action: "view",
      day: "2026-12-30",
      count: 2,
      firstAt: new Date("2026-12-30T08:00:00Z"),
      lastAt: new Date("2026-12-30T09:00:00Z"),
      expiresAt: new Date("2027-03-30T09:00:00Z"),
      ...more,
    });

  it("shows admins names instead of ids, newest first", async () => {
    entry(1);
    entry(2, { dbUserId: oid(PEOPLE.mario._id), kind: "chat" });
    entry(3, { submitId: null, dbUserId: oid(id(99)), kind: "contact-form" });
    const { body } = await load("olga");
    expect(body.data.hasMore).toBe(false);
    expect(
      body.data.rows.map((row: any) => [row.person, row.place, row.project])
    ).toEqual([
      ["Gelöschtes Konto", "Kontaktformular", ""],
      ["Mario Muster", "Unterhaltung", "Dach Karl – Karl Kunde"],
      ["Karl Muster", "Schritt", "Dach Karl – Karl Kunde"],
    ]);
    expect(JSON.stringify(body)).not.toContain("user-upload");
  });

  it("narrows down and goes on where it stopped", async () => {
    for (let n = 1; n <= 52; n++) entry(n);
    entry(60, { dbUserId: oid(PEOPLE.mario._id) });
    entry(61, { submitId: oid(OTHER_PROJECT) });
    const count = async (query: string) =>
      (await load("olga", query)).body.data.rows.length;
    expect(await count(`?person=${PEOPLE.mario._id}`)).toBe(1);
    expect(await count(`?project=${OTHER_PROJECT}`)).toBe(1);
    const first = (await load("olga")).body.data;
    expect([first.rows.length, first.hasMore]).toEqual([50, true]);
    expect(await count(`?before=${first.rows[49]._id}`)).toBe(4);
    expect((await load("olga", "?person=$ne")).status).toBe(400);
  });

  it("is for admins only, and never about another company", async () => {
    entry(1);
    entry(2, {
      tenantId: HOLZ,
      submitId: oid(HOLZ_PROJECT),
      fileName: "Geheim.pdf",
    });
    for (const who of ["otto", "preis", "mario", "karl"] satisfies Who[]) {
      expect((await load(who)).status, who).toBe(403);
    }
    expect((await load(["hanna", "synergie"])).status).toBe(403);
    const own = await load("olga");
    expect(own.body.data.rows).toHaveLength(1);
    expect(JSON.stringify(own.body)).not.toContain("Geheim");
    const other = await load(["hanna", HOLZ]);
    expect(other.body.data.rows.map((row: any) => row.fileName)).toEqual([
      "Geheim.pdf",
    ]);
    // A project of somebody else gives nothing, not even its name.
    const asked = await load(["hanna", HOLZ], `?project=${PROJECT}`);
    expect(asked.body.data.rows).toEqual([]);
  });

  it("does not exist while the function is off", async () => {
    await world.setSwitches({});
    expect((await load("olga")).status).toBe(404);
  });
});

describe("the files of a deleted message", () => {
  const MESSAGE = id(70);
  const CHAT = id(71);
  const say = (names: string[]) => {
    world.put("Chat", {
      _id: CHAT,
      submitId: oid(PROJECT),
      title: "Fragen",
      visibility: "public",
      members: [],
    });
    world.put("Message", {
      _id: MESSAGE,
      submitId: oid(PROJECT),
      chatId: oid(CHAT),
      sentByUserId: oid(PEOPLE.karl._id),
      message: "Bitte ansehen",
      assets: names.map((name) => fileOf(name)),
      createdAt: new Date(),
    });
  };
  const remove = async (who: Who) =>
    world.call(
      who,
      await import(`${API}/submits/[id]/messages/[messageId]/route`),
      { id: PROJECT, messageId: MESSAGE },
      { method: "DELETE" }
    );
  const nightly = async (fails = false) => {
    const { removeWaitingFiles } =
      await import("@com.synergy/frontend-backend-dashboard/storage/fileRemoval");
    const gone: string[] = [];
    const result = await world.in("synergie", () =>
      removeWaitingFiles({
        remove: async (path) => {
          if (fails) throw new Error("storage");
          gone.push(path);
        },
      })
    );
    return { gone, result };
  };

  it("leave the storage in the night after", async () => {
    say(["Rechnung.pdf", "Foto.jpg"]);
    expect((await remove("karl")).status).toBe(200);
    expect(world.get("Message", MESSAGE)).toMatchObject({ assets: [] });
    // The storage does not answer: they wait for the next night.
    expect((await nightly(true)).result).toMatchObject({ failed: 2 });
    const { gone } = await nightly();
    expect(gone.sort()).toEqual(
      ["Foto.jpg", "Rechnung.pdf"].map((name) => pathOf(name).slice(1))
    );
    expect(world.list("FileRemoval")).toEqual([]);
  });

  it("stay if they are used somewhere else", async () => {
    say(["Plan.pdf", "Vertrag.pdf", "Foto.jpg"]);
    world.get("Step", STEP)!.assets = [fileOf("Plan.pdf")];
    world.put("HandoverFolder", {
      submitId: oid(PROJECT),
      items: [{ group: "plans", filePath: pathOf("Vertrag.pdf") }],
    });
    await remove("karl");
    const { gone, result } = await nightly();
    expect(gone).toEqual([pathOf("Foto.jpg").slice(1)]);
    expect(result).toEqual({ removed: 1, kept: 2, failed: 0 });
  });

  it("are only touched if the message may be deleted and are our own", async () => {
    say(["Foto.jpg"]);
    expect((await remove("mario")).status).toBe(403);
    expect(world.list("FileRemoval")).toEqual([]);
    world.get("Message", MESSAGE)!.assets = [
      {
        name: "a",
        filePath: `/user-upload/firma/${HOLZ}/dashboard/${PROJECT}/a.pdf`,
      },
      { name: "b", filePath: "/website/logo.png" },
      { name: "c", filePath: `/user-upload/dashboard/${PROJECT}/../x/c.pdf` },
    ];
    expect((await remove("karl")).status).toBe(200);
    expect(world.list("FileRemoval")).toEqual([]);
  });
});

describe("a project the office closed", () => {
  const load = async (who: Who) =>
    (
      await world.call(who, await import(`${API}/submits/[id]/route`), {
        id: PROJECT,
      })
    ).body.data;

  it("says so, whatever step it was at", async () => {
    expect(await load("karl")).toMatchObject({ isClosed: false });
    world.put("ProjectClosing", {
      submitId: oid(PROJECT),
      entries: [],
      closedAt: new Date(),
    });
    expect(await load("karl")).toMatchObject({
      isClosed: true,
      currentStep: { title: "Montage vorbereiten" },
    });
    const { body } = await world.call(
      "olga",
      await import(`${API}/submits/route`)
    );
    expect(
      Object.fromEntries(
        body.data.map((submit: any) => [submit.title, submit.isClosed])
      )
    ).toEqual({ "Dach Karl": true, "Garage Müller": false });
    await world.setSwitches({});
    expect(await load("olga")).toMatchObject({ isClosed: false });
  });
});

describe("the size of the plant for the planning", () => {
  const sizeOf = async () => {
    const { loadJobFields } =
      await import("@com.synergy/frontend-backend-dashboard/scheduling/jobFields");
    const { kWp, powerFrom } = await world.in("synergie", () =>
      loadJobFields(world.get("Submit", PROJECT)!)
    );
    return [kWp, powerFrom];
  };
  const offer = (kwp: number, accepted: boolean | null) =>
    world.put("Offer", {
      submitId: oid(PROJECT),
      seriesId: oid(id(80)),
      release: { state: "released", version: 1 },
      content: { calculation: { kwp }, lines: [], texts: {} },
      answer: accepted === null ? null : { accepted, at: new Date() },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

  it("is that of the accepted offer", async () => {
    await world.setSwitches({ offers: true });
    offer(8, null);
    offer(9, false);
    expect(await sizeOf()).toEqual([0, "answers"]);
    offer(12.5, true);
    expect(await sizeOf()).toEqual([12.5, "offer"]);
    await world.setSwitches({});
    expect(await sizeOf()).toEqual([0, "answers"]);
  });
});
