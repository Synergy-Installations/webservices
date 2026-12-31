/**
 * Invoices of a Subfirma on the real routes: from its own hours, with its own
 * number, never with a price of the other side, and nobody else in between.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  asMember,
  call,
  DACH,
  get,
  HOLZ,
  id,
  inCompany,
  joinCompany,
  mails,
  openWorld,
  OPERATOR,
  PEOPLE,
  type Person,
  PROJECTS,
  put,
  resetWorld,
  switchOn,
  ZAUN,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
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
// No browser to print with: the text of the page is enough.
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/htmlToPdf",
  () => ({
    PdfError: class extends Error {},
    htmlToPdf: async ({ html }: { html: string }) => Buffer.from(html),
  })
);
vi.setConfig({ testTimeout: 60_000 });

const routes: Record<string, Record<string, unknown>> = {};
beforeAll(async () => {
  await openWorld();
  const api = "../../../app/[locale]/api/dashboard";
  Object.assign(routes, {
    list: await import(`${api}/jobs/[jobId]/invoices/route`),
    one: await import(`${api}/jobs/[jobId]/invoices/[invoiceId]/route`),
    act: await import(`${api}/jobs/[jobId]/invoices/[invoiceId]/action/route`),
    pdf: await import(`${api}/jobs/[jobId]/invoices/[invoiceId]/pdf/route`),
    incoming: await import(`${api}/incoming-invoices/route`),
    move: await import(`${api}/incoming-invoices/[incomingId]/route`),
    paper: await import(`${api}/incoming-invoices/[incomingId]/pdf/route`),
    jobs: await import(`${api}/jobs/route`),
    payments: await import(`${api}/payments/route`),
    evaluation: await import(`${api}/evaluation/route`),
  });
}, 180_000);

const JOB = id(91);
// „Firmendaten“; all settings share one collection (./world.ts).
const letterhead = (company: string, name: string, uid: string) =>
  put("FeatureSettings", {
    _id: `company:${company}`,
    tenantId: company,
    name,
    street: "Musterweg 1",
    postalCode: "9999",
    city: "Musterort",
    uid,
    iban: "AT611904300234573201",
    email: "",
  });
const work = (n: number, person: Person, over: object = {}) =>
  put("WorkTime", {
    _id: id(n),
    tenantId: HOLZ,
    submitId: get("Submit", PROJECTS.holz)!._id,
    day: "2026-11-02",
    persons: 2,
    names: "",
    from: "08:00",
    to: "12:00",
    breakMinutes: 0,
    km: 0,
    note: "Interne Notiz",
    createdBy: PEOPLE[person],
    createdAt: new Date(),
    ...over,
  });
const extra = (n: number, person: Person, over: object = {}) =>
  put("ExtraService", {
    _id: id(n),
    tenantId: HOLZ,
    submitId: get("Submit", PROJECTS.holz)!._id,
    day: "2026-11-03",
    what: "Zusätzliche Stützen",
    persons: 1,
    hours: 3,
    material: "",
    km: 0,
    performedBy: "",
    photos: [],
    createdBy: PEOPLE[person],
    state: "checked",
    reason: "",
    // What Holz charges its customer.
    price: {
      cents: 98_700,
      source: "Büro",
      assumed: false,
      asOf: "2026-11-03",
    },
    sharedAt: null,
    confirmed: null,
    createdAt: new Date(),
    ...over,
  });

beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, { companies: {}, guestCompanies: {} });
  await switchOn(HOLZ, {
    companies: {},
    guestCompanies: {},
    settlements: {},
    extraServices: {},
  });
  await switchOn(DACH, { companies: {} });
  letterhead(HOLZ, "Holz Muster GmbH", "ATU12345678");
  letterhead(DACH, "Dach Muster GmbH", "ATU87654321");
  put("GuestAssignment", {
    _id: JOB,
    kind: "job",
    tenantId: HOLZ,
    submitId: get("Submit", PROJECTS.holz)!._id,
    guestCompanyId: DACH,
    emailAddress: "dora@example.com",
    scope: "Montage am Dach",
    from: "2026-11-01",
    to: "2026-11-30",
    level: "work",
    stepIds: [],
    vaultIds: [],
    requirements: [],
    amountCents: null,
    state: "accepted",
    notes: [],
    people: [{ userId: get("User", PEOPLE.dirk)!._id, since: new Date() }],
    keptOut: [],
    approvals: [],
    acceptedAt: new Date("2026-10-20T10:00:00Z"),
    endedAt: null,
    endedBy: null,
    createdBy: PEOPLE.hanna,
    createdAt: new Date("2026-10-19T10:00:00Z"),
  });
  get("Submit", PROJECTS.holz)!.members.push(
    asMember("dirk", ["read", "write"])
  );
});

const start = (person: Person = "dora", kind = "full", more: object = {}) => {
  as(person);
  return call(routes.list, { jobId: JOB }, { body: { kind }, ...more });
};
const invoice = (body: any) =>
  body.data.invoices.find(({ _id }: any) => _id === body.data.openId);
const save = (draft: any, content: object, person: Person = "dora") => {
  as(person);
  return call(
    routes.one,
    { jobId: JOB, invoiceId: draft._id },
    {
      method: "PUT",
      body: {
        revision: draft.revision,
        content: { ...draft.content, ...content },
      },
    }
  );
};
const act = (invoiceId: string, body: object, person: Person = "dora") => {
  as(person);
  return call(routes.act, { jobId: JOB, invoiceId }, { body });
};
/** Written, priced and on its way. */
const sent = async () => {
  work(92, "dirk");
  const draft = invoice((await start()).body);
  const priced = invoice(
    (
      await save(draft, {
        tax: { rate: 20 },
        lines: draft.content.lines.map((line: any) => ({
          ...line,
          unitCents: 5_000,
        })),
      })
    ).body
  );
  const { status, body } = await act(draft._id, {
    action: "send",
    revision: priced.revision,
  });
  expect({ status, error: body.error }).toEqual({ status: 200 });
  return invoice(body);
};
const incoming = async (person: Person = "hanna", more: object = {}) => {
  as(person);
  return call(routes.incoming, {}, more);
};
const arrived = () => all("IncomingInvoice").at(-1)!;
const move = (body: object, person: Person = "hanna", more: object = {}) => {
  as(person);
  return call(
    routes.move,
    { incomingId: String(arrived()._id) },
    { method: "PATCH", body, ...more }
  );
};

describe("the draft of a Subfirma", () => {
  it("has its own hours and checked extra work, without prices of others", async () => {
    work(92, "dirk");
    work(93, "hugo");
    extra(94, "dirk");
    extra(95, "dirk", { state: "open", what: "Noch nicht geprüft" });
    extra(96, "hugo", { what: "Von Holz selbst" });
    const { status, body } = await start();
    expect(status).toBe(201);
    const { content, number } = invoice(body);
    expect(number).toBeNull();
    expect(
      content.lines.map(({ description, quantity, unitCents }: any) => [
        description,
        quantity,
        unitCents,
      ])
    ).toEqual([
      ["Arbeitsstunden", 8, null],
      ["Zusatzleistung: Zusätzliche Stützen", 3, null],
    ]);
    expect(content).toMatchObject({
      recipient: "Holz Muster GmbH\nMusterweg 1\n9999 Musterort",
      customerUid: "ATU12345678",
      serviceFrom: "2026-11-02",
      serviceTo: "2026-11-03",
    });
    const answer = JSON.stringify(body);
    for (const secret of ["98700", "Interne Notiz", "Projekt holz"]) {
      expect(answer).not.toContain(secret);
    }
    // Written in the Subfirma, nothing of it at the other side.
    expect(all("Invoice")[0]).toMatchObject({ tenantId: DACH, isForJob: true });
    expect((await incoming()).body.data.invoices).toEqual([]);
  });

  it("takes the agreed amount instead of hours", async () => {
    work(92, "dirk");
    get("GuestAssignment", JOB)!.amountCents = 250_000;
    const { content } = invoice((await start()).body);
    expect(content.lines).toHaveLength(1);
    expect(content.lines[0]).toMatchObject({
      description: "Montage am Dach",
      unitCents: 250_000,
    });
  });

  it("is for the admins of that company only", async () => {
    expect((await start("dirk")).status).toBe(403);
    for (const other of ["zita", "hanna", "karl"] as const) {
      expect([403, 404]).toContain((await start(other)).status);
    }
    // Whatever company the tab names.
    for (const company of [HOLZ, DACH, ZAUN]) {
      const { status } = await start("zita", "full", { company });
      expect([403, 404]).toContain(status);
    }
    expect(all("Invoice")).toEqual([]);
  });

  it("needs the function at the other company, and a job that began", async () => {
    await switchOn(HOLZ, { companies: {}, guestCompanies: {} });
    expect((await start()).body.code).toBe("NO_SETTLEMENTS");
    await switchOn(HOLZ, {
      companies: {},
      guestCompanies: {},
      settlements: {},
    });
    get("GuestAssignment", JOB)!.acceptedAt = null;
    expect((await start()).status).toBe(404);
  });

  it("can still be written after the job is over", async () => {
    get("GuestAssignment", JOB)!.state = "ended";
    expect((await start()).status).toBe(201);
  });
});

describe("sending", () => {
  it("is refused as long as something is missing", async () => {
    work(92, "dirk");
    const draft = invoice((await start()).body);
    const { status, body } = await act(draft._id, {
      action: "send",
      revision: draft.revision,
    });
    expect(status).toBe(400);
    expect(body.error).toContain("Preis fehlt");
    expect(all("IncomingInvoice")).toEqual([]);
    expect(get("Invoice", draft._id)!.number).toBeNull();
  });

  it("gives a number of the Subfirma and arrives once", async () => {
    const paper = await sent();
    expect(paper.number).toMatch(/^RE-\d{4}-0001$/);
    expect(paper.arrival.state).toBe("received");
    expect(arrived()).toMatchObject({
      tenantId: HOLZ,
      guestCompanyId: DACH,
      number: paper.number,
      state: "received",
    });
    expect(mails.map(({ to }) => to)).toEqual(["hanna@example.com"]);
    // Sent a second time, it is still one.
    expect((await act(paper._id, { action: "send" })).status).toBe(200);
    expect(all("IncomingInvoice")).toHaveLength(1);
    // Nothing on it changes any more.
    expect((await save(paper, { title: "Anders" })).status).toBe(409);
    expect(arrived().content.lines[0].price).toBeNull();
    // Holz counts for itself.
    expect(
      await inCompany(HOLZ, () =>
        all("InvoiceCounter").filter(({ _id }) => String(_id).includes(HOLZ))
      )
    ).toEqual([]);
  });

  it("takes Bauleistung with the tax going over", async () => {
    get("GuestAssignment", JOB)!.amountCents = 250_000;
    const draft = invoice((await start()).body);
    const { body } = await save(draft, {
      tax: { rate: 0, reason: "Bauleistung: Übergang der Steuerschuld" },
    });
    const done = await act(draft._id, {
      action: "send",
      revision: invoice(body).revision,
    });
    expect(done.status).toBe(200);
    expect(arrived().content.tax.rate).toBe(0);
  });
});

describe("at the company it worked for", () => {
  it("is there for the office that sees prices, and nobody else", async () => {
    await sent();
    const { status, body } = await incoming();
    expect(status).toBe(200);
    expect(body.data.invoices).toMatchObject([
      {
        company: "Dach Muster GmbH",
        project: "Projekt holz",
        state: "received",
      },
    ]);
    expect((await incoming("hugo")).status).toBe(403);
    expect((await incoming("kira")).status).toBe(403);
    // Another company has none, and cannot reach this one.
    expect((await incoming("zita")).status).toBe(404);
    for (const company of [HOLZ, ZAUN, DACH]) {
      const { status: there } = await move({ action: "approve" }, "zita", {
        company,
      });
      expect([403, 404, 409]).toContain(there);
    }
    expect([403, 404, 409]).toContain(
      (await move({ action: "approve" }, "dora")).status
    );
    expect(arrived().state).toBe("received");
  });

  it("goes from question to answer, release and payment", async () => {
    const paper = await sent();
    mails.length = 0;
    expect((await move({ action: "ask", text: "" })).status).toBe(400);
    await move({ action: "ask", text: "Welche Tage waren das?" });
    expect(arrived().state).toBe("asked");
    // Holz does not answer itself.
    expect((await move({ action: "answer", text: "Egal" })).status).toBe(400);
    const { body } = await act(paper._id, {
      action: "answer",
      text: "Montag und Dienstag.",
    });
    expect(invoice(body).arrival.notes.map(({ text }: any) => text)).toEqual([
      "Welche Tage waren das?",
      "Montag und Dienstag.",
    ]);
    expect(JSON.stringify(body)).not.toContain("byUserId");
    // Not paid before somebody released it.
    expect((await move({ action: "pay", paidOn: "2026-12-01" })).status).toBe(
      409
    );
    expect((await move({ action: "approve" })).status).toBe(200);
    expect((await move({ action: "pay", paidOn: "2999-01-01" })).status).toBe(
      400
    );
    expect((await move({ action: "pay", paidOn: "2026-12-01" })).status).toBe(
      200
    );
    expect(arrived()).toMatchObject({ state: "paid", paidOn: "2026-12-01" });
    expect(mails.map(({ to }) => to)).toEqual([
      "dora@example.com",
      "hanna@example.com",
      "dora@example.com",
      "dora@example.com",
    ]);
  });

  it("needs the right to release", async () => {
    await sent();
    joinCompany(HOLZ, "karl", ["offer:*"]);
    const seen = (await incoming("karl")).body.data;
    expect(seen.mayRelease).toBe(false);
    expect((await move({ action: "approve" }, "karl")).status).toBe(403);
  });

  it("hears of a Storno, and gets the next one", async () => {
    const paper = await sent();
    expect((await act(paper._id, { action: "cancel" })).status).toBe(400);
    const { body } = await act(paper._id, {
      action: "cancel",
      reason: "Falsche Stunden",
    });
    expect(invoice(body).number).toMatch(/-0002$/);
    expect(arrived()).toMatchObject({ state: "cancelled" });
    expect(arrived().cancelledBy).toMatch(/-0002$/);
    expect((await move({ action: "approve" })).status).toBe(409);
    expect((await start()).status).toBe(201);
  });

  it("prints the paper of the company that wrote it", async () => {
    await sent();
    as("hanna");
    const mine = await call(routes.paper, {
      incomingId: String(arrived()._id),
    });
    expect(mine.status).toBe(200);
    expect(mine.body).toContain("Dach Muster GmbH");
    as("zita");
    const theirs = await call(routes.paper, {
      incomingId: String(arrived()._id),
    });
    expect(theirs.status).toBe(404);
  });

  it("is kept when the function is switched off", async () => {
    await sent();
    await switchOn(HOLZ, { companies: {}, guestCompanies: {} });
    expect((await incoming()).body.data.invoices).toHaveLength(1);
    as("dora");
    const { body } = await call(routes.jobs);
    expect(body.data.jobs[0].isBillable).toBe(true);
  });
});

describe("the money from jobs, at the Subfirma", () => {
  const moneyOn = {
    companies: {},
    offers: {},
    projectClosing: {},
    invoiceDrafts: {},
    paymentTracking: {},
    evaluation: {},
  };
  beforeEach(async () => {
    await switchOn(DACH, moneyOn);
    await switchOn(HOLZ, {
      ...moneyOn,
      guestCompanies: {},
      settlements: {},
    });
  });
  const payments = async (person: Person, more: object = {}) => {
    as(person);
    return call(routes.payments, {}, more);
  };
  const numbers = async (person: Person = "dora") => {
    as(person);
    const { status, body } = await call(
      routes.evaluation,
      {},
      { path: "evaluation?from=2026-01-01&to=2027-12-31&compare=before" }
    );
    const section = body.data?.find(({ key }: any) => key === "jobs");
    return {
      status,
      rows: section?.rows.map(({ key, amount, items }: any) => [
        key,
        amount,
        items.length,
      ]),
    };
  };

  it("stands apart, with what the other company made of it", async () => {
    const paper = await sent();
    const { status, body } = await payments("dora");
    expect(status).toBe(200);
    expect(body.data.rows).toEqual([]);
    expect(body.data.jobs).toMatchObject([
      {
        invoiceId: paper._id,
        customer: "Holz Muster GmbH",
        title: "Montage am Dach",
        netCents: 40_000,
        grossCents: 48_000,
        state: "received",
        paidOn: null,
      },
    ]);
    // Nothing of the project it was for.
    expect(JSON.stringify(body)).not.toContain("Projekt holz");
    expect((await numbers()).rows).toEqual([
      ["billed", 40_000, 1],
      ["paid", 0, 0],
      ["open", 48_000, 1],
    ]);

    await move({ action: "approve" });
    await move({ action: "pay", paidOn: "2026-12-01" });
    const paid = (await payments("dora")).body.data.jobs;
    expect(paid).toMatchObject([{ state: "paid", paidOn: "2026-12-01" }]);
    expect((await numbers()).rows).toEqual([
      ["billed", 40_000, 1],
      ["paid", 48_000, 1],
      ["open", 0, 0],
    ]);
  });

  it("takes a Storno back", async () => {
    const paper = await sent();
    await act(paper._id, { action: "cancel", reason: "Falsche Stunden" });
    expect((await payments("dora")).body.data.jobs).toEqual([]);
    expect((await numbers()).rows).toEqual([
      ["billed", 0, 1],
      ["paid", 0, 0],
      ["open", 0, 0],
    ]);
  });

  it("is for people who see prices, in that company only", async () => {
    await sent();
    expect((await payments("dirk")).status).toBe(403);
    expect((await numbers("dirk")).status).toBe(403);
    // Holz got the invoice: for it that is no income.
    expect((await payments("hanna")).body.data.jobs).toEqual([]);
    expect((await numbers("hanna")).rows).toBeUndefined();
    const other = await payments("zita", { company: DACH });
    expect([403, 404, 409]).toContain(other.status);
  });
});
