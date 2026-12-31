import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exampleInvoice } from "../../../../../../packages/frontend/backend/dashboard/src/closing/__tests__/exampleInvoice";
import {
  createWorld,
  HOLZ,
  id,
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
const { rendered } = vi.hoisted(() => ({ rendered: [] as string[] }));
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/htmlToPdf",
  () => ({
    PdfError: class extends Error {},
    htmlToPdf: async ({ html }: { html: string }) => {
      rendered.push(html);
      return Buffer.from("PDF");
    },
  })
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/logo",
  () => ({ loadLogo: async () => null })
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/storage/storedFiles",
  () => ({
    storeSubmitFile: async ({ filename }: { filename: string }) => ({
      name: filename,
      filePath: `/user-upload/dashboard/x/${filename}`,
      type: "application/pdf",
    }),
    readStoredFile: async () => ({ bytes: Buffer.from("PDF") }),
    fetchStoredFile: async () => new Response("x"),
  })
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api/dashboard";
const INVOICES = `${API}/submits/[id]/invoices`;
const accounts = () => import(`${INVOICES}/accounts/route`);
const sending = () => import(`${INVOICES}/[invoiceId]/send/route`);
const reminding = () => import(`${INVOICES}/[invoiceId]/reminder/route`);
const paying = () => import(`${INVOICES}/[invoiceId]/payments/route`);
const undoing = () =>
  import(`${INVOICES}/[invoiceId]/payments/[paymentId]/route`);
const overview = () => import(`${API}/payments/route`);
const importing = () => import(`${API}/payments/import/route`);
const today = () => import(`${API}/today/route`);
type Who = Person | [Person, string];

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 60_000);

const ON = {
  projectClosing: true,
  invoiceDrafts: true,
  invoiceMails: true,
  paymentTracking: true,
  todayPage: true,
} as const;

const dayBefore = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** 1.200 €; 40 days old, so 26 days overdue. */
const invoice = (
  number: string | null,
  {
    submitId = PROJECT,
    issuedOn = dayBefore(40),
    ...more
  }: Record<string, unknown> & { submitId?: string; issuedOn?: string } = {}
): string => {
  const { _id, createdAt, updatedAt, ...doc } = exampleInvoice("1", number);
  return world.put("Invoice", {
    ...doc,
    issuedOn: number ? issuedOn : null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...more,
    submitId: oid(submitId),
  });
};

beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
  rendered.length = 0;
  // Preis works in the office and has the prices, but reads only this project.
  (world.get("User", PEOPLE.preis._id) as any).accessRights = [
    "submit:*",
    "offer:*",
    "offer:release",
  ];
  (world.get("Submit", PROJECT) as any).members.push({
    userUid: PEOPLE.preis._id,
    rights: ["read", "write"],
  });
});

const view = async (who: Who, id = PROJECT) =>
  world.call(who, await accounts(), { id });
const pay = async (who: Who, invoiceId: string, body: object, id = PROJECT) =>
  world.call(who, await paying(), { id, invoiceId }, { body });
const send = async (who: Who, invoiceId: string, body: object, id = PROJECT) =>
  world.call(who, await sending(), { id, invoiceId }, { body });
const remind = async (who: Who, invoiceId: string, body: object) =>
  world.call(who, await reminding(), { id: PROJECT, invoiceId }, { body });
const all = async (who: Who) => world.call(who, await overview(), {});
const bank = async (who: Who, body: object) =>
  world.call(who, await importing(), {}, { body });
const runs = () =>
  world
    .list("AuditLog")
    .map(({ entityType, action }) => `${entityType} ${action}`);
const LATER = dayBefore(-20);

describe("sending an invoice", () => {
  it("goes out after a click, with the PDF, and is written down", async () => {
    const id = invoice("2027-0012");
    const { status, body } = await send("preis", id, {
      to: "karl@example.com",
      seen: 0,
    });
    expect(status).toBe(200);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: "karl@example.com",
      subject: "Rechnung 2027-0012: Photovoltaik-Anlage",
    });
    expect(mails[0].text).toContain("Zu zahlen: 1.200,00 €");
    expect(mails[0].text).toContain("AT61 1904 3002 3457 3201");
    expect(mails[0].attachments?.[0].content.toString()).toBe("PDF");
    expect(body.data.accounts[id].letters).toMatchObject([
      { kind: "invoice", to: "karl@example.com", by: "Preis Muster" },
    ]);
    expect(runs()).toContain("invoice update");
  });

  it("does not go out twice by mistake, but again if somebody wants it", async () => {
    const id = invoice("2027-0012");
    const to = "karl@example.com";
    await send("preis", id, { to, seen: 0 });
    expect((await send("preis", id, { to, seen: 0 })).status).toBe(409);
    expect(mails).toHaveLength(1);
    expect((await send("preis", id, { to, seen: 1 })).status).toBe(200);
    expect(mails).toHaveLength(2);
  });

  it("is not written down if the mail did not go", async () => {
    const id = invoice("2027-0012");
    state.mailFails = true;
    const { status, body } = await send("preis", id, {
      to: "karl@example.com",
      seen: 0,
    });
    expect(status).toBe(502);
    expect(body.error).toContain("nicht hinaus");
    expect(world.list("InvoiceLetter")).toEqual([]);
  });

  it("can only be noted, and wants an address otherwise", async () => {
    const id = invoice("2027-0012");
    expect((await send("preis", id, { to: "", seen: 0 })).status).toBe(400);
    const { body } = await send("preis", id, { isByHand: true, seen: 0 });
    expect(body.data.accounts[id].letters[0].to).toBeNull();
    expect(mails).toEqual([]);
  });

  it("is not for drafts, cancelled ones or people without the right", async () => {
    const to = { to: "karl@example.com", seen: 0 };
    expect((await send("preis", invoice(null), to)).status).toBe(409);
    const cancelled = invoice("2027-0013", {
      cancelledBy: { invoiceId: "x", number: "2027-0014", day: "2027-01-01" },
    });
    expect((await send("preis", cancelled, to)).status).toBe(409);
    const id = invoice("2027-0015");
    for (const who of ["petra", "mario", "karl", "fremd"] as const) {
      expect((await send(who, id, to)).status, who).toBe(403);
    }
    // An invoice of another project does not answer under this one.
    const other = invoice("2027-0016", { submitId: OTHER_PROJECT });
    expect((await send("preis", other, to)).status).toBe(404);
    expect(mails).toEqual([]);
  });

  it("does not exist while it is switched off", async () => {
    const id = invoice("2027-0012");
    const { invoiceMails: _off, ...others } = ON;
    await world.setSwitches(others);
    expect(
      (await send("preis", id, { to: "karl@example.com", seen: 0 })).status
    ).toBe(404);
    const { body } = await view("preis");
    expect(body.data).toMatchObject({ sends: false, tracks: true });
  });

  it("carries a QR code to pay with", async () => {
    const id = invoice("2027-0012");
    await send("preis", id, { to: "karl@example.com", seen: 0 });
    expect(rendered[0]).toContain("Zahlen mit Code");
    await world.setSwitches({
      ...ON,
      paymentTracking: { transferCode: false },
    });
    const next = invoice("2027-0013");
    await send("preis", next, { to: "karl@example.com", seen: 0 });
    expect(rendered[1]).not.toContain("Zahlen mit Code");
  });
});

describe("payments", () => {
  it("leaves out invoices to other companies: no project here", async () => {
    invoice("RE-1");
    invoice("RE-2", { submitId: id(77), isForJob: true });
    const { body } = await world.call("olga", await overview());
    expect(
      body.data.rows.map(({ number }: { number: string }) => number)
    ).toEqual(["RE-1"]);
  });

  it("adds up parts and says once that it is paid", async () => {
    const id = invoice("2027-0012");
    const first = await pay("preis", id, {
      cents: "200,00",
      day: dayBefore(2),
      note: "Anzahlung bar",
    });
    expect(first.status).toBe(200);
    expect(first.body.data.accounts[id].balance).toMatchObject({
      state: "overdue",
      openCents: 1_000_00,
    });
    expect(world.get("Invoice", id)?.paidAt ?? null).toBeNull();

    const second = await pay("preis", id, {
      cents: "1.000",
      day: dayBefore(1),
    });
    expect(second.body.data.accounts[id].balance.state).toBe("paid");
    expect(world.get("Invoice", id)?.paidAt).toBeInstanceOf(Date);
    expect(runs().filter((run) => run === "payment create")).toHaveLength(2);

    // Taken back: open again.
    const [{ _id: paymentId }] = second.body.data.accounts[id].payments;
    const undone = await world.call(
      "preis",
      await undoing(),
      { id: PROJECT, invoiceId: id, paymentId },
      { method: "DELETE" }
    );
    expect(undone.body.data.accounts[id].balance.openCents).toBe(1_000_00);
    expect(world.get("Invoice", id)?.paidAt).toBeNull();
    expect(runs()).toContain("payment delete");
  });

  it("starts a rule that waits for it", async () => {
    await world.setSwitches({ ...ON, notificationCenter: true });
    const id = invoice("2027-0012");
    await pay("preis", id, { cents: "1.200", day: dayBefore(0) });
    const news = world.list("Notice").map(({ text }) => text);
    expect(news).toContain("Rechnung 2027-0012 bezahlt");
  });

  it("refuses what is no payment", async () => {
    const id = invoice("2027-0012");
    const { status, body } = await pay("preis", id, { cents: "viel", day: "" });
    expect(status).toBe(400);
    expect(Object.keys(body.fields)).toEqual(["cents", "day"]);
    expect(
      (await pay("preis", invoice(null), { cents: "1", day: dayBefore(0) }))
        .status
    ).toBe(409);
  });

  it("is nobody's business but that of who sees prices", async () => {
    const id = invoice("2027-0012");
    await pay("olga", id, { cents: "5", day: dayBefore(0) });
    for (const who of ["petra", "mario", "karl", "fremd"] as const) {
      expect((await view(who)).status, who).toBe(403);
      expect((await all(who)).status, who).toBe(403);
      expect(
        (await pay(who, id, { cents: "1", day: "2027-01-01" })).status
      ).toBe(403);
      expect((await bank(who, {})).status, who).toBe(403);
    }
    expect(world.list("Payment")).toHaveLength(1);
  });
});

describe("reminders", () => {
  const to = { to: "karl@example.com", termDay: LATER };

  it("go one after the other, each once", async () => {
    const id = invoice("2027-0012");
    const before = await view("preis");
    expect(before.body.data.accounts[id].next).toMatchObject({
      kind: "reminder",
      isDue: true,
    });
    expect((await remind("preis", id, { kind: "first", ...to })).status).toBe(
      409
    );
    const { status, body } = await remind("preis", id, {
      kind: "reminder",
      ...to,
    });
    expect(status).toBe(200);
    expect(mails[0].subject).toBe("Erinnerung: Rechnung 2027-0012");
    expect(mails[0].text).toContain("1.200,00 €");
    expect(body.data.accounts[id].next).toMatchObject({
      kind: "first",
      isDue: false,
    });
    expect(
      (await remind("preis", id, { kind: "reminder", ...to })).status
    ).toBe(409);
    expect(mails).toHaveLength(1);
  });

  it("have Spesen only if they are switched on, whatever the page sends", async () => {
    const id = invoice("2027-0012");
    await remind("preis", id, { kind: "reminder", ...to });
    await remind("preis", id, { kind: "first", ...to, chargeCents: 99_00 });
    expect(world.list("InvoiceLetter").map((l) => l.chargeCents)).toEqual([
      0, 0,
    ]);
    await world.setSwitches({
      ...ON,
      paymentTracking: { charges: true, chargeAmount: 15 },
    });
    await remind("preis", id, { kind: "second", ...to });
    expect(mails[2].text).toContain("Mahnspesen: 15,00 €");
    expect(mails[2].text).toContain("Zu zahlen: 1.215,00 €");
    const { body } = await view("preis");
    expect(body.data.accounts[id]).toMatchObject({
      next: null,
      balance: { openCents: 1_215_00 },
    });
  });

  it("are not for invoices that are not overdue", async () => {
    const id = invoice("2027-0012", { issuedOn: dayBefore(3) });
    expect(
      (await remind("preis", id, { kind: "reminder", ...to })).status
    ).toBe(409);
    const late = invoice("2027-0013");
    const wrong = await remind("preis", late, {
      kind: "reminder",
      to: "karl@example.com",
      termDay: dayBefore(1),
    });
    expect(wrong.body.fields).toHaveProperty("termDay");
    expect(mails).toEqual([]);
  });

  it("stand in „Wartet auf Sie“ of who may send them", async () => {
    invoice("2027-0012");
    const waiting = async (who: Who) => {
      const { body } = await world.call(who, await today(), {});
      return (body.data?.waiting ?? [])
        .filter(({ kind }: { kind: string }) => kind === "paymentReminder")
        .map(({ detail }: { detail: string }) => detail);
    };
    expect(await waiting("preis")).toEqual([
      "Zahlungserinnerung zu 2027-0012, offen 1.200,00 €",
    ]);
    expect(await waiting("petra")).toEqual([]);
    expect(await waiting(["hanna", HOLZ])).toEqual([]);
  });
});

describe("the list of all invoices", () => {
  it("shows only projects the person may read, of this company", async () => {
    invoice("2027-0012");
    invoice("2027-0013", { submitId: OTHER_PROJECT });
    invoice(null);
    invoice("HO-1", { submitId: HOLZ_PROJECT, tenantId: HOLZ });
    const numbers = async (who: Who) =>
      (await all(who)).body.data.rows.map(
        ({ number }: { number: string }) => number
      );
    expect(await numbers("preis")).toEqual(["2027-0012"]);
    expect((await numbers("olga")).sort()).toEqual(["2027-0012", "2027-0013"]);
    expect(await numbers(["hanna", HOLZ])).toEqual(["HO-1"]);
  });

  it("knows which one was cancelled after it was paid", async () => {
    const id = invoice("2027-0012", {
      cancelledBy: { invoiceId: "x", number: "2027-0014", day: "2027-01-01" },
    });
    invoice("2027-0013", {
      cancelledBy: { invoiceId: "y", number: "2027-0015", day: "2027-01-01" },
    });
    await pay("olga", id, { cents: "100", day: dayBefore(1) });
    expect((await all("olga")).body.data.rows).toMatchObject([
      {
        number: "2027-0012",
        balance: { state: "credit", creditCents: 100_00 },
      },
    ]);
  });
});

describe("the bank statement", () => {
  const MAPPING = {
    day: "Buchungsdatum",
    amount: "Betrag",
    purpose: "Verwendungszweck",
    payer: "Partnername",
  };
  const file = (...lines: string[]) => ({
    kind: "file",
    mapping: MAPPING,
    content: [
      "Buchungsdatum;Partnername;Betrag;Verwendungszweck",
      ...lines,
    ].join("\n"),
  });
  const german = (key: string) => key.split("-").reverse().join(".");
  const day = german(dayBefore(1));

  it("only suggests, and enters what somebody confirms", async () => {
    const id = invoice("2027-0012");
    const statement = file(
      `${day};Karl Kunde;1.200,00;Rechnung 2027-0012`,
      `${day};Vermieter;-900,00;Miete`
    );
    const looked = await bank("preis", statement);
    expect(looked.body.data).toMatchObject({
      skipped: 1,
      applied: null,
      rows: [
        {
          row: 2,
          isKnown: false,
          match: { invoiceId: id, kind: "sure" },
        },
      ],
    });
    expect(world.list("Payment")).toEqual([]);

    const entered = await bank("preis", {
      ...statement,
      choices: [{ row: 2, invoiceId: id }],
    });
    expect(entered.body.data.applied).toBe(1);
    expect(world.list("Payment")).toMatchObject([
      { cents: 1_200_00, source: "bank", day: dayBefore(1) },
    ]);
    // Of the other line nothing is kept.
    expect(JSON.stringify(world.list("Payment"))).not.toContain("Miete");

    // The same file again: known, and nothing to enter twice.
    const again = await bank("preis", statement);
    expect(again.body.data.rows).toMatchObject([
      { isKnown: true, match: null },
    ]);
    expect(
      (
        await bank("preis", {
          ...statement,
          choices: [{ row: 2, invoiceId: id }],
        })
      ).status
    ).toBe(400);
    expect(world.list("Payment")).toHaveLength(1);
  });

  it("never offers invoices the person may not see, nor enters them", async () => {
    const other = invoice("2027-0013", { submitId: OTHER_PROJECT });
    const foreign = invoice("2027-0014", {
      submitId: HOLZ_PROJECT,
      tenantId: HOLZ,
    });
    const statement = file(
      `${day};Berta Müller;1.200,00;2027-0013`,
      `${day};Anton Müller;1.200,00;2027-0014`
    );
    const looked = await bank("preis", statement);
    expect(looked.body.data.open).toEqual([]);
    expect(looked.body.data.rows.map((row: any) => row.match)).toEqual([
      null,
      null,
    ]);
    for (const invoiceId of [other, foreign]) {
      const { status } = await bank("preis", {
        ...statement,
        choices: [{ row: 2, invoiceId }],
      });
      expect(status).toBe(400);
    }
    expect(world.list("Payment")).toEqual([]);
  });

  it("does not exist while it is switched off", async () => {
    const { paymentTracking: _off, ...others } = ON;
    await world.setSwitches(others);
    expect((await bank("olga", file())).status).toBe(404);
    expect((await all("olga")).status).toBe(404);
  });
});
