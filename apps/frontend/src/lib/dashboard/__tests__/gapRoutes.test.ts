import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileStorage } from "@com.synergy/frontend-backend-dashboard/storage/funnelUploadRetention";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  id,
  oid,
  OTHER_PROJECT,
  OTHER_STEP,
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

/** The task of the night, and what it took out of the storage. */
const nightlyRun = async (
  storage: FileStorage,
  company = "synergie"
): Promise<{ gone: string[]; result: unknown }> => {
  const { removeWaitingFiles } =
    await import("@com.synergy/frontend-backend-dashboard/storage/fileRemoval");
  const gone: string[] = [];
  const result = await world.in(company, () =>
    removeWaitingFiles({
      list: storage.list,
      remove: async (path) => {
        await storage.remove(path);
        gone.push(path);
      },
    })
  );
  return { gone, result };
};

/** A storage with these files, by their paths. */
const storageOf = (paths: string[]) => {
  const files = new Set(paths);
  return {
    files,
    list: async (folder: string) => {
      const names = new Map<string, boolean>();
      for (const path of Array.from(files)) {
        if (!path.startsWith(folder)) continue;
        const [name, ...rest] = path.slice(folder.length).split("/");
        names.set(name, rest.length > 0);
      }
      return Array.from(names, ([ObjectName, IsDirectory]) => ({
        ObjectName,
        IsDirectory,
      }));
    },
    remove: async (path: string) => {
      for (const file of Array.from(files)) {
        if (path.endsWith("/") ? file.startsWith(path) : file === path) {
          files.delete(file);
        }
      }
    },
  };
};

describe("a deleted project", () => {
  const remove = async (who: Who, project = PROJECT) =>
    world.call(
      who,
      await import(`${API}/submits/[id]/route`),
      { id: project },
      { method: "DELETE" }
    );
  const contents = async (who: Who, project = PROJECT) =>
    world.call(who, await import(`${API}/submits/[id]/contents/route`), {
      id: project,
    });
  const folder = (project: string) => `user-upload/dashboard/${project}`;

  it("says before what goes with it, to admins only", async () => {
    world.get("Step", STEP)!.assets = [fileOf("Plan.pdf")];
    expect((await contents("otto")).status).toBe(403);
    expect((await contents("karl")).status).toBe(403);
    expect((await contents("hanna")).status).toBe(403);
    expect((await contents("olga")).body.data).toEqual({
      steps: 2,
      chats: 0,
      offers: 0,
      files: 1,
      hasBooking: false,
    });
  });

  it("stands in the log without a word about the customer", async () => {
    await remove("olga");
    const [entry, ...others] = world
      .list("AuditLog")
      .filter(({ action }) => action === "delete");
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ entityType: "submit" });
    expect(String(entry.submitId)).toBe(PROJECT);
    expect(entry.label).toMatch(/^eingegangen am \d\d\.\d\d\.\d{4}$/);
    expect(entry.changes).toMatchObject([{ before: "2 Schritte" }]);
    expect(JSON.stringify(entry)).not.toMatch(/karl/i);
  });

  it("takes its files with it in the night after", async () => {
    const own = [
      `${folder(PROJECT)}/synergy-upload-1a-Lose.pdf`,
      `${folder(PROJECT)}-${STEP}/synergy-upload-1b-Plan.pdf`,
      `${folder(PROJECT)}undefined/synergy-upload-1c-Alt.pdf`,
    ];
    const others = [
      `${folder(OTHER_PROJECT)}/synergy-upload-1a-Bleibt.pdf`,
      `user-upload/firma/${HOLZ}/dashboard/${PROJECT}/synergy-upload-1a-x.pdf`,
      `user-upload/funnel/${PROJECT}/synergy-upload-1a-y.pdf`,
      "website/logo.png",
    ];
    const storage = storageOf([...own, ...others]);
    expect((await remove("otto")).status).toBe(403);
    expect(world.list("FileRemoval")).toEqual([]);
    expect((await remove("olga")).status).toBe(200);
    expect(Array.from(storage.files)).toEqual([...own, ...others]);

    // Another company has a look first: nothing of it is theirs.
    expect((await nightlyRun(storage, HOLZ)).gone).toEqual([]);
    const { result } = await nightlyRun(storage);
    expect(result).toEqual({ removed: 3, kept: 0, failed: 0 });
    expect(Array.from(storage.files)).toEqual(others);
    expect(world.list("FileRemoval")).toEqual([]);
  });

  it("asks for the files of a step, too, but only for those in it", async () => {
    const waiting = () => world.list("FileRemoval").map((row) => row.filePath);
    const path = (name: string) => `${folder(PROJECT)}-${STEP}/${name}`;
    const step = world.get("Step", STEP)!;
    step.assets = ["a.pdf", "b.pdf"].map((name) => ({
      name,
      filePath: `/${path(name)}`,
    }));
    step.tasks = [
      { id: "t1", title: "Foto", photos: [{ filePath: `/${path("c.jpg")}` }] },
    ];
    const params = { id: PROJECT, stepId: STEP };
    const route = await import(`${API}/submits/[id]/steps/[stepId]/route`);
    const foreign = `/${folder(OTHER_PROJECT)}/x.pdf`;
    const taken = await world.call("olga", route, params, {
      method: "PUT",
      body: { removeAssets: [`/${path("a.pdf")}`, foreign] },
    });
    expect(taken.status).toBe(200);
    expect(waiting()).toEqual([path("a.pdf")]);
    const deleted = await world.call("olga", route, params, {
      method: "DELETE",
    });
    expect(deleted.status).toBe(200);
    expect(waiting()).toEqual(["a.pdf", "b.pdf", "c.jpg"].map(path));
  });

  /** What a visitor sent with the questionnaire. */
  const answered = (...paths: string[]) => ({
    1: {
      form: {
        photos: {
          selected: {
            selectedFiles: paths.map((path) => ({
              name: "Dach.jpg",
              downloadUrl: `https://files.example.com/${path}`,
            })),
          },
        },
      },
    },
  });

  it("takes the files of the questionnaire along, unless another one names them", async () => {
    const own = "user-upload/funnel/abc/synergy-upload-1a-Dach.jpg";
    const read = "funnel-uploads/0a1b2c3d/17-Zaehler.pdf";
    const shared = "user-upload/funnel/abc/synergy-upload-1b-Haus.jpg";
    const contact = "user-upload/contact-form/synergy-upload-1c-Brief.pdf";
    const foreign = `user-upload/firma/${HOLZ}/funnel/abc/synergy-upload-1d-x.jpg`;
    const all = [own, read, shared, contact, foreign];
    const storage = storageOf(all);
    world.get("Submit", PROJECT)!.data = answered(...all);
    world.get("Submit", OTHER_PROJECT)!.data = answered(shared);
    expect((await remove("olga")).status).toBe(200);
    expect(Array.from(storage.files)).toEqual(all);

    const { gone, result } = await nightlyRun(storage);
    expect(gone).toEqual([own, read]);
    expect(result).toEqual({ removed: 2, kept: 1, failed: 0 });
    expect(world.list("FileRemoval")).toEqual([]);
  });

  it("leaves what is used somewhere else, and tries again", async () => {
    const kept = `${folder(PROJECT)}/synergy-upload-1a-Plan.pdf`;
    const own = `${folder(PROJECT)}/synergy-upload-1a-Weg.pdf`;
    const storage = storageOf([kept, own]);
    world.get("Step", OTHER_STEP)!.assets = [
      { name: "Plan.pdf", filePath: `/${kept}` },
    ];
    await remove("olga");
    const down = {
      list: async () => {
        throw new Error("storage");
      },
      remove: storage.remove,
    };
    expect((await nightlyRun(down)).result).toMatchObject({ failed: 1 });
    expect(world.list("FileRemoval")).toHaveLength(1);
    expect((await nightlyRun(storage)).gone).toEqual([own]);
    expect(Array.from(storage.files)).toEqual([kept]);
    expect(world.list("FileRemoval")).toEqual([]);
  });

  it("of former times is only counted", async () => {
    const lost = id(99);
    const storage = storageOf([
      `${folder(PROJECT)}/synergy-upload-1a-a.pdf`,
      `${folder(lost)}/synergy-upload-1a-b.pdf`,
      `${folder(lost)}-${STEP}/synergy-upload-1a-c.pdf`,
      `user-upload/firma/${HOLZ}/dashboard/${lost}/synergy-upload-1a-d.pdf`,
    ]);
    world.put("Chat", { submitId: oid(lost), title: "Alt", members: [] });
    const { countLeftovers } =
      await import("@com.synergy/frontend-backend-dashboard/storage/leftovers");
    expect(await world.in("synergie", () => countLeftovers(storage))).toEqual({
      documents: { Chat: 1 },
      storage: { projects: 1, files: 2 },
    });
    expect(await world.in(HOLZ, () => countLeftovers(null))).toEqual({
      documents: {},
      storage: null,
    });
    expect(world.list("Chat")).toHaveLength(1);
    expect(storage.files.size).toBe(4);
  });

  it("keeps all files of a project that is there", async () => {
    const storage = storageOf([`${folder(PROJECT)}/synergy-upload-1a-a.pdf`]);
    world.put("FileRemoval", {
      filePath: `${folder(PROJECT)}/`,
      askedAt: new Date(),
    });
    expect((await nightlyRun(storage)).gone).toEqual([]);
    expect(world.list("FileRemoval")).toEqual([]);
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
  const nightly = (fails = false) =>
    nightlyRun({
      list: async () => [],
      remove: async () => {
        if (fails) throw new Error("storage");
      },
    });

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

  it("stay if somebody put them into an own field", async () => {
    say(["Plan.pdf", "Foto.jpg"]);
    world.put("CustomValues", {
      target: "step",
      targetId: STEP,
      submitId: oid(PROJECT),
      values: { a1: "Text", b2: [fileOf("Plan.pdf")] },
      updatedAt: new Date(),
    });
    await remove("karl");
    expect((await nightly()).gone).toEqual([pathOf("Foto.jpg").slice(1)]);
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
