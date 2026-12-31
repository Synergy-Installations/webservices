import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWorld,
  HOLZ,
  HOLZ_PROJECT,
  mails,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PROJECT,
  state,
  type World,
} from "./dailyWorld";

vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
const { pdf, storage } = vi.hoisted(() => ({
  pdf: vi.fn(),
  storage: { fails: false, files: [] as string[] },
}));
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/companyPdf",
  () => ({ companyPdf: pdf })
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/storage/storedFiles",
  () => ({
    storeSubmitFile: async (input: { submitId: string; filename: string }) => {
      if (storage.fails) throw new Error("no storage");
      const filePath = `/user-upload/dashboard/${input.submitId}/${storage.files.length}-${input.filename}`;
      storage.files.push(filePath);
      return { name: input.filename, filePath, type: "application/pdf" };
    },
    readStoredFile: async () => ({ bytes: Buffer.from("PDF") }),
    signedFileUrl: async () => "https://files.example.com/x",
    fetchStoredFile: async () => new Response("x"),
  })
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard/submits/[id]";
const list = () => import(`${API}/signatures/route`);
const drafts = () => import(`${API}/signatures/acceptances/route`);
const draft = () =>
  import(`${API}/signatures/acceptances/[acceptanceId]/route`);
const sign = () => import(`${API}/signatures/sign/route`);
const paper = () => import(`${API}/signatures/[signedId]/pdf/route`);
const again = () => import(`${API}/signatures/[signedId]/send/route`);
const extra = () => import(`${API}/extra-services/[serviceId]/route`);
type Who = Person | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const ON = {
  signatures: true,
  extraServices: true,
  handoverFolder: true,
  allTasks: true,
  stepTasks: true,
} as const;
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
  storage.fails = false;
  storage.files = [];
  pdf.mockReset().mockResolvedValue(Buffer.from("PDF"));
});

const DRAWN = [[100, 100, 400, 200, 600, 120]];
const by = (...sides: string[]) =>
  sides.map((side) => ({ side, name: `Name ${side}`, strokes: DRAWN }));
const PROTOCOL = {
  day: "2026-12-01",
  place: "Musterweg 1",
  people: "",
  scope: "Anlage mit 10 kWp",
  result: "withDefects",
  remarks: "",
  defects: [
    {
      id: "abc123",
      text: "Kabel hängt",
      dueDate: "2026-12-20",
      photos: [
        {
          name: "Kabel.jpg",
          type: "image/jpeg",
          filePath: `/user-upload/dashboard/${PROJECT}/kabel.jpg`,
        },
      ],
    },
  ],
};

const write = async (who: Who, body: object = PROTOCOL, id = PROJECT) =>
  world.call(who, await drafts(), { id }, { body });
const look = async (who: Who, kind: string, item: string, id = PROJECT) =>
  world.call(
    who,
    await sign(),
    { id },
    { query: `?kind=${kind}&item=${item}` }
  );
const put = async (who: Who, body: object, id = PROJECT) =>
  world.call(who, await sign(), { id, locale: "at-AT" }, { body });
/** Reads it and signs exactly that. */
const signIt = async (who: Who, kind: string, item: string) => {
  const shown = await look(who, kind, item);
  expect(shown.status).toBe(200);
  return put(who, {
    kind,
    item,
    hash: shown.body.data.hash,
    place: "Wien",
    signatures: by(...shown.body.data.sides),
  });
};
const newProtocol = async (who: Who = "mario") => {
  const { status, body } = await write(who);
  expect(status).toBe(201);
  return body.data.acceptanceId as string;
};
const service = (over: object = {}, submitId = PROJECT) =>
  world.put("ExtraService", {
    submitId: oid(submitId),
    day: "2026-12-01",
    what: "Kabelkanal",
    persons: 1,
    hours: 2,
    material: "",
    km: 0,
    performedBy: "",
    photos: [],
    createdBy: PEOPLE.mario._id,
    state: "checked",
    reason: "",
    price: { cents: 9_900, source: "x", assumed: false, asOf: "2026-12-01" },
    sharedAt: new Date(),
    confirmed: null,
    ...over,
  });

describe("the Abnahmeprotokoll", () => {
  it("is signed once, by both, and then nobody can change it", async () => {
    const id = await newProtocol();
    const done = await signIt("mario", "acceptance", id);
    expect(done.status).toBe(201);
    expect(done.body.data).toMatchObject({
      tasks: 1,
      problems: [],
      drafts: [],
      signed: [
        {
          title: "Abnahmeprotokoll vom 01.12.2026",
          names: ["Name customer", "Name company"],
        },
      ],
    });
    const revision = 1;
    expect(
      (
        await world.call(
          "olga",
          await draft(),
          { id: PROJECT, acceptanceId: id },
          { method: "PUT", body: { ...PROTOCOL, revision } }
        )
      ).status
    ).toBe(409);
    expect(
      (
        await world.call(
          "olga",
          await draft(),
          { id: PROJECT, acceptanceId: id },
          { method: "DELETE" }
        )
      ).status
    ).toBe(409);
    expect((await look("olga", "acceptance", id)).status).toBe(409);
    expect(world.list("SignedDocument")).toHaveLength(1);
  });

  it("Mängel become tasks with day and photo, the PDF goes into the Mappe and to both", async () => {
    const id = await newProtocol();
    await signIt("mario", "acceptance", id);
    expect(world.list("Task")).toMatchObject([
      {
        title: "Kabel hängt",
        dueDate: "2026-12-20",
        note: "Aus: Abnahmeprotokoll vom 01.12.2026",
        photos: [{ name: "Kabel.jpg" }],
        source: { kind: "signature", item: "abc123" },
      },
    ]);
    const [signed] = world.list("SignedDocument") as any[];
    expect(signed.pdf.filePath).toBe(storage.files[0]);
    expect(world.list("HandoverFolder")).toMatchObject([
      {
        items: [{ group: "completion", filePath: storage.files[0] }],
        release: { state: "draft" },
      },
    ]);
    expect(mails.map(({ to }) => to)).toEqual([
      "karl@example.com",
      "office@synergie.cc",
    ]);
    expect(mails[0].text).toContain("Abnahmeprotokoll vom 01.12.2026");
    expect(world.list("AuditLog")).toMatchObject([
      { entityType: "signature", entityId: signed._id },
    ]);
  });

  it("nobody signs something else than they read", async () => {
    const id = await newProtocol();
    const shown = await look("mario", "acceptance", id);
    const changed = await world.call(
      "olga",
      await draft(),
      { id: PROJECT, acceptanceId: id },
      {
        method: "PUT",
        body: { ...PROTOCOL, scope: "Etwas anderes", revision: 1 },
      }
    );
    expect(changed.status).toBe(200);
    const answer = await put("mario", {
      kind: "acceptance",
      item: id,
      hash: shown.body.data.hash,
      place: "Wien",
      signatures: by("customer", "company"),
    });
    expect(answer.status).toBe(409);
    expect(world.list("SignedDocument")).toEqual([]);
    expect(world.list("Task")).toEqual([]);
  });

  it("needs both names and drawings, and a complete Protokoll", async () => {
    const id = await newProtocol();
    const shown = await look("mario", "acceptance", id);
    const answer = await put("mario", {
      kind: "acceptance",
      item: id,
      hash: shown.body.data.hash,
      place: "",
      signatures: by("customer"),
    });
    expect(answer.status).toBe(400);
    expect(Object.keys(answer.body.fields).sort()).toEqual([
      "company",
      "place",
    ]);
    const open = await write("mario", { ...PROTOCOL, result: null });
    const refused = await look(
      "mario",
      "acceptance",
      open.body.data.acceptanceId
    );
    expect(refused.status).toBe(400);
    expect(refused.body.fields).toHaveProperty("result");
  });

  it("stays signed if PDF, storage or mail fail, and can be finished later", async () => {
    const id = await newProtocol();
    pdf.mockRejectedValueOnce(new Error("no browser"));
    const first = await signIt("mario", "acceptance", id);
    expect(first.status).toBe(201);
    expect(first.body.data.problems).toHaveLength(1);
    expect(mails).toEqual([]);
    const [signed] = world.list("SignedDocument") as any[];
    const params = {
      id: PROJECT,
      locale: "at-AT",
      signedId: String(signed._id),
    };
    state.mailFails = true;
    const second = await world.call("olga", await again(), params, {
      method: "POST",
      body: {},
    });
    expect(second.body.data.problems).toEqual([
      expect.stringContaining("nicht an beide"),
    ]);
    state.mailFails = false;
    const third = await world.call("olga", await again(), params, {
      method: "POST",
      body: {},
    });
    expect(third.body.data.problems).toEqual([]);
    expect(mails).toHaveLength(2);
    // One PDF, once in the folder.
    expect(storage.files).toHaveLength(1);
    expect((world.list("HandoverFolder") as any[])[0].items).toHaveLength(1);
  });

  it("does not touch a Mappe the customer has already", async () => {
    world.put("HandoverFolder", {
      submitId: oid(PROJECT),
      items: [],
      revision: 1,
      release: {
        state: "released",
        version: 1,
        writtenBy: [],
        released: {
          by: { kind: "person", userId: PEOPLE.olga._id },
          at: new Date(),
        },
        sent: null,
        withdrawn: null,
      },
    });
    const id = await newProtocol();
    const answer = await signIt("mario", "acceptance", id);
    expect(answer.body.data.problems).toEqual([
      expect.stringContaining("schon übergeben"),
    ]);
    expect((world.list("HandoverFolder") as any[])[0].items).toEqual([]);
  });

  it("makes no tasks while „Alle Aufgaben“ is off", async () => {
    await world.setSwitches({ signatures: true });
    const id = await newProtocol();
    const answer = await signIt("mario", "acceptance", id);
    expect(answer.body.data).toMatchObject({ tasks: 0, problems: [] });
    expect(world.list("Task")).toEqual([]);
  });
});

describe("a Zusatzleistung", () => {
  it("the customer signs in their own dashboard, without a price", async () => {
    const item = service();
    const shown = await look("karl", "extraService", item);
    expect(JSON.stringify(shown.body.data.content)).not.toContain("99");
    const answer = await signIt("karl", "extraService", item);
    expect(answer.status).toBe(201);
    expect(world.get("ExtraService", item)).toMatchObject({
      confirmed: { name: "Name customer", userId: PEOPLE.karl._id },
    });
    expect((await signIt2("karl", item)).status).toBe(409);
  });
  const signIt2 = (who: Who, item: string) =>
    put(who, {
      kind: "extraService",
      item,
      hash: "x",
      place: "Wien",
      signatures: by("customer"),
    });

  it("or on the phone of the Monteur", async () => {
    const item = service();
    expect((await signIt("mario", "extraService", item)).status).toBe(201);
    expect(world.get("ExtraService", item)).toMatchObject({
      confirmed: { name: "Name customer", userId: PEOPLE.mario._id },
    });
  });

  it("a click is no longer enough, unless the company wants it so", async () => {
    const item = service();
    const click = async () =>
      world.call(
        "karl",
        await extra(),
        { id: PROJECT, serviceId: item },
        { method: "PATCH", body: { action: "confirm" } }
      );
    expect((await click()).status).toBe(409);
    await world.setSwitches({
      ...ON,
      signatures: { extraServices: false },
    });
    expect((await click()).status).toBe(200);
  });

  it("only what the office shows the customer", async () => {
    const hidden = service({ sharedAt: null });
    expect((await look("karl", "extraService", hidden)).status).toBe(404);
    expect((await look("mario", "extraService", hidden)).status).toBe(409);
  });
});

describe("who may what", () => {
  it("strangers and other companies get nothing", async () => {
    const id = await newProtocol();
    await signIt("mario", "acceptance", id);
    const [signed] = world.list("SignedDocument") as any[];
    const signedId = String(signed._id);
    for (const who of ["fremd", "petra", ["hanna", HOLZ]] as Who[]) {
      const answers = [
        await world.call(who, await list(), { id: PROJECT }),
        await write(who),
        await look(who, "acceptance", id),
        await put(who, { kind: "acceptance", item: id }),
        await world.call(who, await paper(), { id: PROJECT, signedId }),
        await world.call(
          who,
          await again(),
          { id: PROJECT, signedId },
          { method: "POST", body: {} }
        ),
      ];
      for (const { status } of answers) {
        expect([403, 404], String(who)).toContain(status);
      }
    }
  });

  it("an id of another Anfrage or company does not open here", async () => {
    const id = await newProtocol();
    await signIt("mario", "acceptance", id);
    const [signed] = world.list("SignedDocument") as any[];
    const signedId = String(signed._id);
    expect((await look("petra", "acceptance", id, OTHER_PROJECT)).status).toBe(
      404
    );
    expect(
      (
        await world.call("petra", await paper(), {
          id: OTHER_PROJECT,
          signedId,
        })
      ).status
    ).toBe(404);
    expect(
      (
        await world.call(["hanna", HOLZ], await paper(), {
          id: HOLZ_PROJECT,
          signedId,
        })
      ).status
    ).toBe(404);
    expect(
      (await world.call(["hanna", HOLZ], await list(), { id: HOLZ_PROJECT }))
        .body.data
    ).toMatchObject({ signed: [], drafts: [] });
  });

  it("the customer sees what is signed, never a draft", async () => {
    await newProtocol();
    const before = await world.call("karl", await list(), { id: PROJECT });
    expect(before.body.data).toMatchObject({
      mayWrite: false,
      signed: [],
      drafts: [],
    });
    expect((await write("karl")).status).toBe(403);
    const second = await newProtocol("olga");
    await signIt("olga", "acceptance", second);
    const [signed] = world.list("SignedDocument") as any[];
    const open = await world.call("karl", await paper(), {
      id: PROJECT,
      signedId: String(signed._id),
    });
    expect(open.status).toBe(302);
  });

  it("switched off nothing opens", async () => {
    await world.setSwitches({ extraServices: true });
    for (const who of ["olga", "mario", "karl"] as Person[]) {
      expect(
        (await world.call(who, await list(), { id: PROJECT })).status,
        who
      ).toBe(404);
    }
    expect((await write("olga")).status).toBe(404);
  });
});
