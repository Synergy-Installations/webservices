import { Types } from "mongoose";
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
  all,
  as,
  call,
  DACH,
  HOLZ,
  inCompany,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  PROJECTS,
  put,
  request,
  resetWorld,
  setState,
  switchOn,
} from "./world";
import {
  strFromU8,
  unzipSync,
} from "../../../../../../packages/frontend/backend/dashboard/src/storage/__tests__/unzip";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
  process.env.UPLOAD_TOKEN_SECRET = "only-for-tests-0123456789abcdef";
  process.env.BUNNY_UPLOAD_ENDPOINT = "https://upload.example";
  process.env.BUNNY_PULL_HOSTNAME = "files.example";
  delete process.env.BUNNY_PRIVATE_HOSTNAME;
  delete process.env.BUNNY_PRIVATE_TOKEN_KEY;
  delete process.env.TRIGGER_SECRET_KEY;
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

const load = async () => ({
  page: await import("../../../app/[locale]/api/dashboard/settings/data/route"),
  work: await import("../../../app/[locale]/api/dashboard/settings/data/work/route"),
  part: await import("../../../app/[locale]/api/dashboard/settings/data/[exportId]/[partId]/route"),
  support:
    await import("../../../app/[locale]/api/dashboard/settings/support/route"),
  store:
    await import("@com.synergy/frontend-backend-dashboard/companies/dataExportStore"),
});
let route: Awaited<ReturnType<typeof load>>;

/** The storage: path without a slash in front → bytes. */
const stored = new Map<string, Uint8Array>();
/** Paths it does not answer for right now. */
const broken = new Set<string>();

beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(async () => {
  await resetWorld();
  stored.clear();
  broken.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (address: string | URL, init?: RequestInit) => {
      const url = new URL(String(address));
      const path = decodeURIComponent(url.pathname.slice(1));
      if (init?.method === "PUT") {
        stored.set(path, new Uint8Array(init.body as unknown as Uint8Array));
        return new Response("{}", { status: 201 });
      }
      if (broken.has(path)) throw new Error("timeout");
      const bytes = stored.get(path);
      return bytes
        ? new Response(bytes, {
            headers: {
              "content-type": "application/octet-stream",
              "content-length": String(bytes.byteLength),
            },
          })
        : new Response("", { status: 404 });
    })
  );
  await switchOn(OPERATOR, {
    companies: {},
    supportAccess: {},
    dataExport: { days: 5 },
  });
  as("hanna");
});
afterEach(() => vi.unstubAllGlobals());

const at = (company: string, project: string, name: string) =>
  `user-upload/firma/${company}/dashboard/${project}/synergy-upload-0a1b2c-${name}`;

/** Something in both companies, with files. */
function fill() {
  const plan = at(HOLZ, PROJECTS.holz, "Plan.pdf");
  stored.set(plan, new Uint8Array([1, 2, 3]));
  put("Step", {
    tenantId: HOLZ,
    submitId: new Types.ObjectId(PROJECTS.holz),
    title: "Montage",
    order: 1,
    members: [{ userAuthId: "clerk_kira", rights: ["read"] }],
    assets: [{ name: "Plan.pdf", filePath: `/${plan}` }],
    tasks: [
      {
        id: "t1",
        title: "Foto",
        photos: [
          {
            name: "Weg.jpg",
            filePath: `/${at(HOLZ, PROJECTS.holz, "Weg.jpg")}`,
          },
          // A path that was slipped in: a file of another company.
          {
            name: "Fremd.jpg",
            filePath: `/${at(DACH, PROJECTS.dach, "x.jpg")}`,
          },
        ],
      },
    ],
  });
  stored.set(at(DACH, PROJECTS.dach, "x.jpg"), new Uint8Array([9]));
  put("Team", {
    tenantId: HOLZ,
    name: "Team Nord",
    icsToken: "geheimes-kennwort",
    externalCalendarUrl: "https://kalender.example/geheim",
  });
  put("Contact", {
    tenantId: HOLZ,
    kind: "person",
    firstName: "Kira",
    lastName: "Kundin",
    emails: ["kira@example.com"],
    words: ["kira"],
    createdBy: PEOPLE.hanna,
  });
  put("Contact", {
    tenantId: DACH,
    kind: "person",
    lastName: "Nichtfürholz",
    emails: ["fremd@example.com"],
  });
  put("Qualification", {
    tenantId: HOLZ,
    kind: "insurance",
    name: "Haftpflicht",
    file: { name: "Polizze.pdf", bytes: Buffer.from("polizze") },
  });
  put("Payment", {
    tenantId: HOLZ,
    submitId: new Types.ObjectId(PROJECTS.holz),
    cents: 123400,
    day: "2027-01-05",
    source: "hand",
    byUserId: PEOPLE.hanna,
    note: "",
  });
  // Somebody of Dach, whose id got into a record of Holz.
  put("Task", {
    tenantId: HOLZ,
    title: "Anrufen",
    assigneeId: new Types.ObjectId(PEOPLE.dora),
    createdBy: new Types.ObjectId(PEOPLE.hanna),
    state: "open",
  });
}

const workUntilDone = async () => {
  for (let round = 0; round < 10; round++) {
    const { data } = (await call(route.work, {}, { body: {} })).body;
    if (data.exports[0].state !== "working") return data.exports[0];
  }
  throw new Error("Never done");
};

/** Every text and file of all packages, by path. */
const unpack = (): Record<string, Uint8Array> =>
  Object.assign(
    {},
    ...all("DataExport").flatMap(({ parts }) =>
      parts
        .filter(({ kind }: { kind: string }) => kind !== "single")
        .map(({ filePath }: { filePath: string }) =>
          unzipSync(stored.get(filePath.slice(1))!)
        )
    )
  );

describe("„Daten mitnehmen“", () => {
  it("packs everything of the company and nothing of another one", async () => {
    fill();
    const asked = await call(route.page, {}, { body: {} });
    expect(asked.status).toBe(201);
    expect(asked.body.data.whyNot).toMatch(/gerade/);
    const done = await workUntilDone();
    expect(done).toMatchObject({ state: "ready", missing: 2 });

    const files = unpack();
    const names = Object.keys(files);
    expect(names).toContain("Bitte zuerst lesen.txt");
    const steps = strFromU8(files["Tabellen/Schritte.csv"]);
    expect(steps).toContain("Montage");
    const contacts = strFromU8(files["Vollständig/Kontakte.json"]);
    expect(contacts).toContain("kira@example.com");
    expect(strFromU8(files["Tabellen/Zahlungen.csv"])).toContain("1234");
    expect(strFromU8(files["Tabellen/Mitarbeiter.csv"])).toContain(
      "hanna@example.com"
    );
    expect(
      names
        .filter((name) => name.endsWith("Plan.pdf"))
        .map((name) => files[name])
    ).toEqual([new Uint8Array([1, 2, 3])]);
    expect(strFromU8(files["Nachweise/Polizze.pdf"])).toBe("polizze");

    // Nothing of others, no keys, no names of people it does not know.
    const everything = names.map((name) => strFromU8(files[name])).join("\n");
    for (const secret of [
      "fremd@example.com",
      "Nichtfürholz",
      "Dach Muster",
      "dora@example.com",
      "Dora",
      "geheimes-kennwort",
      "kalender.example",
      "clerk_",
      "tenantId",
    ]) {
      expect(everything, secret).not.toContain(secret);
    }
    expect(names.some((name) => name.includes("Fremd"))).toBe(false);
    // Nothing there: no empty table either.
    expect(names).not.toContain("Tabellen/Angebote.csv");
    expect(strFromU8(files["Tabellen/Aufgaben.csv"])).toContain(
      "Person außerhalb der Firma"
    );
  });

  it("tells the admin who asked, and gives the packages only to admins there", async () => {
    fill();
    await call(route.page, {}, { body: {} });
    const done = await workUntilDone();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: "hanna@example.com",
      subject: "Ihre Daten sind bereit",
    });
    expect(mails[0].text).toContain("/dashboard/einstellungen/daten");

    const params = { exportId: done.id, partId: done.parts[0].id };
    const own = await route.part.GET(request("x", { company: HOLZ }), {
      params,
    });
    expect(own.status).toBe(200);
    expect(own.headers.get("content-disposition")).toContain("Daten 1.zip");
    expect(
      all("AuditLog").some(({ label }) => label === "Daten mitnehmen")
    ).toBe(true);

    as("hugo");
    expect((await call(route.part, params, { company: HOLZ })).status).toBe(
      403
    );
    as("dora");
    expect((await call(route.part, params, { company: DACH })).status).toBe(
      404
    );
    as(null);
    expect((await call(route.part, params, { company: HOLZ })).status).toBe(
      401
    );
  });

  it("is over after some days, and the packages go", async () => {
    fill();
    await call(route.page, {}, { body: {} });
    const done = await workUntilDone();
    all("DataExport")[0].expiresAt = new Date(Date.now() - 1000);
    const params = { exportId: done.id, partId: done.parts[0].id };
    expect((await call(route.part, params, { company: HOLZ })).status).toBe(
      404
    );
    const { body } = await call(route.page, {});
    expect(body.data.exports[0]).toMatchObject({ state: "expired", parts: [] });
    await route.store.workEverywhere(20_000);
    expect(all("DataExport")[0]).toMatchObject({ state: "expired", parts: [] });
    expect(all("FileRemoval").map(({ filePath }) => filePath)).toEqual(
      expect.arrayContaining([expect.stringContaining(done.id)])
    );
    // The plan of the project stays.
    expect(
      all("FileRemoval").some(({ filePath }) => filePath.includes("Plan"))
    ).toBe(false);
  });

  it("also works when the company may only read, and when it is closed", async () => {
    for (const state of ["readOnly", "closed"]) {
      await resetWorld();
      await switchOn(OPERATOR, { companies: {}, dataExport: {} });
      as("hanna");
      setState(HOLZ, state);
      expect((await call(route.page, {}, { body: {} })).status).toBe(201);
      expect((await workUntilDone()).state).toBe("ready");
      as("hugo");
      expect((await call(route.page, {})).status).toBe(403);
    }
  });

  it("only one at a time and a few in a day, and only with the switch", async () => {
    expect((await call(route.page, {}, { body: {} })).status).toBe(201);
    expect((await call(route.page, {}, { body: {} })).status).toBe(409);
    await workUntilDone();
    for (let count = 1; count < 3; count++) {
      expect((await call(route.page, {}, { body: {} })).status).toBe(201);
      await workUntilDone();
    }
    const tooMany = await call(route.page, {}, { body: {} });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error).toMatch(/Morgen/);

    await switchOn(OPERATOR, { companies: {} });
    expect((await call(route.page, {})).status).toBe(404);
    expect(await route.store.workEverywhere(20_000)).toBe(false);
  });

  it("nobody who is there for help takes the data along", async () => {
    await call(route.page, {}, { body: {} });
    const done = await workUntilDone();
    expect(
      (await call(route.support, {}, { body: { level: "write", days: 1 } }))
        .status
    ).toBeLessThan(300);
    as("olga");
    const options = { company: HOLZ };
    expect((await call(route.page, {}, options)).status).toBe(403);
    expect((await call(route.page, {}, { ...options, body: {} })).status).toBe(
      403
    );
    const answer = await call(
      route.part,
      { exportId: done.id, partId: done.parts[0].id },
      options
    );
    expect(answer.status).toBe(403);
  });

  it("goes on after a break, and gives up on a file that never comes", async () => {
    fill();
    broken.add(at(HOLZ, PROJECTS.holz, "Plan.pdf"));
    await call(route.page, {}, { body: {} });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (let round = 0; round < 4; round++) {
      await call(route.work, {}, { body: {} });
      // Nobody waits for the pause between two tries here.
      const [doc] = all("DataExport");
      if (doc.state === "working") doc.busyUntil = null;
    }
    vi.mocked(console.error).mockRestore();
    const { data } = (await call(route.page, {})).body;
    expect(data.exports[0]).toMatchObject({ state: "ready", missing: 3 });
  });

  it("in pieces of any size nothing is lost and nothing comes twice", async () => {
    fill();
    const extra = ["Eins.pdf", "Zwei.pdf", "Drei.pdf"].map((name) =>
      at(HOLZ, PROJECTS.holzOther, name)
    );
    for (const path of extra) stored.set(path, new Uint8Array([7]));
    put("Message", {
      tenantId: HOLZ,
      submitId: new Types.ObjectId(PROJECTS.holzOther),
      message: "Siehe Anhang",
      assets: extra.map((filePath) => ({
        name: filePath.split("-").pop(),
        filePath: `/${filePath}`,
      })),
    });
    const { packFiles, START } =
      await import("@com.synergy/frontend-backend-dashboard/companies/dataPieces");
    const found: string[] = [];
    await inCompany(HOLZ, async () => {
      let position = { ...START, stage: "files" as const };
      for (let round = 0; round < 20; round++) {
        // No time at all: one file each time.
        const piece = await packFiles(position, { until: 0, giveUp: false });
        if (piece.zip) found.push(...Object.keys(unzipSync(piece.zip)));
        if (!piece.next) return;
        position = piece.next as typeof position;
      }
      throw new Error("Never done");
    });
    expect(found.map((name) => name.split("/").pop()).sort()).toEqual([
      "Drei.pdf",
      "Eins.pdf",
      "Plan.pdf",
      "Zwei.pdf",
    ]);
  });

  it("in the background for every company that waits, each for itself", async () => {
    fill();
    await call(route.page, {}, { body: {} });
    as("dora");
    await call(route.page, {}, { body: {} });
    expect(await route.store.workEverywhere(60_000)).toBe(false);
    expect(all("DataExport").map(({ state }) => state)).toEqual([
      "ready",
      "ready",
    ]);
    expect(mails.map(({ to }) => to).sort()).toEqual([
      "dora@example.com",
      "hanna@example.com",
    ]);
    const paths = all("DataExport").map(({ tenantId, parts }) =>
      parts.every(({ filePath }: { filePath: string }) =>
        filePath.startsWith(`/user-upload/firma/${tenantId}/`)
      )
    );
    expect(paths).toEqual([true, true]);
  });
});
