import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  call,
  DACH,
  HOLZ,
  id,
  mails,
  openWorld,
  OPERATOR,
  resetWorld,
  setState,
  switchOn,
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
  "@com.synergy/frontend-backend-dashboard/mail/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 60_000 });

const load = async () => ({
  help: await import("../../../app/[locale]/api/dashboard/help/route"),
  one: await import("../../../app/[locale]/api/dashboard/help/[requestId]/route"),
  inbox:
    await import("../../../app/[locale]/api/dashboard/operator/help/route"),
  answer:
    await import("../../../app/[locale]/api/dashboard/operator/help/[requestId]/route"),
  news: await import("../../../app/[locale]/api/dashboard/news/route"),
  allNews:
    await import("../../../app/[locale]/api/dashboard/operator/news/route"),
  oneNews:
    await import("../../../app/[locale]/api/dashboard/operator/news/[newsId]/route"),
});
let route: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, {
    companies: {},
    supportAccess: {},
    helpRequests: {},
    news: {},
  });
  as("hanna");
});

const QUESTION = {
  text: "Das Angebot lässt sich nicht speichern.",
  page: `/dashboard/submits/${id(1)}/angebot`,
  problem: "500 PUT dashboard/submits/…/offers/…",
};
const ask = (body: unknown = QUESTION, company = HOLZ) =>
  call(route.help, {}, { method: "POST", company, body });
const listOf = (company = HOLZ) => call(route.help, {}, { company });
const firstId = () => String(all("HelpRequest")[0]._id);
const answer = (body: unknown, requestId = firstId()) =>
  call(route.answer, { requestId }, { method: "PUT", body });

describe("asking SYNERGIE", () => {
  it("goes to the operator, with the page and the error code", async () => {
    const { status, body } = await ask();
    expect(status).toBe(201);
    expect(body.data.requests).toMatchObject([
      {
        state: "open",
        isOwn: true,
        entries: [{ side: "company", text: QUESTION.text }],
      },
    ]);
    expect(all("HelpRequest")).toMatchObject([
      { tenantId: HOLZ, page: QUESTION.page, problem: QUESTION.problem },
    ]);
    expect(mails.map(({ to }) => to)).toEqual(["office@synergie.cc"]);

    as("olga");
    const inbox = await call(route.inbox, {});
    expect(inbox.body.data).toMatchObject([
      {
        company: { id: HOLZ },
        page: QUESTION.page,
        problem: QUESTION.problem,
        support: null,
      },
    ]);
  });

  it("takes nothing along that is no address and no code", async () => {
    await ask({
      text: "Hilfe",
      page: "/dashboard/kontakte?q=Huber",
      problem: "Der Kunde Huber wurde nicht gefunden.",
      tenantId: DACH,
      state: "closed",
    });
    expect(all("HelpRequest")).toMatchObject([
      { tenantId: HOLZ, page: "", problem: "", state: "open" },
    ]);
  });

  it("needs a text", async () => {
    expect((await ask({ ...QUESTION, text: "  " })).status).toBe(400);
    expect((await ask({ text: "x".repeat(3_001) })).status).toBe(400);
    expect(all("HelpRequest")).toEqual([]);
  });

  it("is for people of other companies, not for customers and SYNERGIE", async () => {
    as("kira");
    expect((await ask()).status).toBe(403);
    expect((await ask(QUESTION, OPERATOR)).status).toBe(404);
    as("olga");
    expect((await ask(QUESTION, OPERATOR)).status).toBe(404);
    expect(all("HelpRequest")).toEqual([]);
  });

  it("is not there while it is switched off", async () => {
    await switchOn(OPERATOR, { companies: {} });
    expect((await listOf()).status).toBe(404);
    expect((await ask()).status).toBe(404);
    as("olga");
    expect((await call(route.inbox, {})).status).toBe(404);
  });

  it("still works when the company may only read, or is closed", async () => {
    setState(HOLZ, "readOnly");
    expect((await ask()).status).toBe(201);
    setState(HOLZ, "closed");
    expect((await ask()).status).toBe(201);
    as("hugo");
    expect((await ask()).status).toBe(403);
  });
});

describe("who reads a question", () => {
  it("the person, the admins of the company, and nobody else", async () => {
    as("hugo");
    await ask();
    expect((await listOf()).body.data.requests).toHaveLength(1);
    as("hanna");
    await ask({ text: "Nur für Administratoren" });
    expect((await listOf()).body.data.requests).toHaveLength(2);
    as("hugo");
    expect((await listOf()).body.data.requests).toHaveLength(1);
    as("dora");
    expect((await listOf(DACH)).body.data.requests).toEqual([]);
    expect((await call(route.inbox, {}, { company: DACH })).status).toBe(403);
  });

  it("only they write more, and the question is open again", async () => {
    await ask();
    const requestId = firstId();
    as("olga");
    await answer({ text: "Bitte neu laden." });
    const more = (company: string) =>
      call(
        route.one,
        { requestId },
        { method: "PUT", company, body: { text: "Hilft nicht." } }
      );
    as("dora");
    expect((await more(DACH)).status).toBe(404);
    as("hugo");
    expect((await more(HOLZ)).status).toBe(404);
    as("hanna");
    expect((await more(HOLZ)).status).toBe(200);
    expect(all("HelpRequest")[0]).toMatchObject({ state: "open" });
    expect(all("HelpRequest")[0].entries).toHaveLength(3);

    const done = await call(
      route.one,
      { requestId },
      { method: "PUT", company: HOLZ, body: { isDone: true } }
    );
    expect(done.body.data.requests).toMatchObject([{ state: "closed" }]);
  });
});

describe("the answer", () => {
  it("stands in the company that asked, and goes to the person", async () => {
    as("hugo");
    await ask();
    mails.length = 0;
    as("olga");
    const { status, body } = await answer({ text: "Bitte neu laden." });
    expect(status).toBe(200);
    expect(body.data).toMatchObject([{ state: "answered" }]);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toContain("hugo");
    expect(mails[0].text).toContain("Bitte neu laden.");

    as("hugo");
    const { requests } = (await listOf()).body.data;
    // No name of a person at SYNERGIE.
    expect(requests[0].entries[1]).toMatchObject({
      side: "operator",
      name: "",
    });
  });

  it("needs a question that is there", async () => {
    as("olga");
    expect((await answer({ text: "Ja" }, id(77))).status).toBe(404);
    expect((await answer({ text: "Ja" }, "x")).status).toBe(404);
  });
});

describe("letting SYNERGIE in right away", () => {
  const withSupport = { ...QUESTION, support: { days: 3, level: "read" } };

  it("is the same access as in the settings, in the same log", async () => {
    const { body } = await ask(withSupport);
    expect(body.data.support).toMatchObject({ level: "read" });
    expect(body.data.canLetIn).toBe(false);
    expect(all("SupportAccess")).toMatchObject([
      { tenantId: HOLZ, level: "read" },
    ]);
    expect(all("AuditLog")).toMatchObject([
      { tenantId: HOLZ, entityType: "supportAccess", action: "create" },
    ]);
    as("olga");
    const inbox = await call(route.inbox, {});
    expect(inbox.body.data[0].support).toMatchObject({ level: "read" });
  });

  it("only admins may, and not more than the settings allow", async () => {
    as("hugo");
    expect((await listOf()).body.data.canLetIn).toBe(false);
    expect((await ask(withSupport)).status).toBe(403);
    as("hanna");
    expect(
      (await ask({ ...QUESTION, support: { days: 90, level: "read" } })).status
    ).toBe(400);
    expect(all("SupportAccess")).toEqual([]);
    expect(all("HelpRequest")).toEqual([]);
  });

  it("SYNERGIE does not ask itself while it is there for help", async () => {
    await ask(withSupport);
    as("olga");
    expect((await ask()).status).toBe(403);
    expect(all("HelpRequest")).toHaveLength(1);
  });
});

describe("„Was ist neu“", () => {
  const ITEM = {
    title: "Neue Suche",
    text: "Rechts oben bei der Lupe.",
    day: "2026-01-02",
    isPublished: true,
  };
  const add = (body: unknown) =>
    call(route.allNews, {}, { method: "POST", body });
  const news = async (company = HOLZ) =>
    (await call(route.news, {}, { company })).body.data;

  it("is written by SYNERGIE and read in every company", async () => {
    as("olga");
    expect((await add(ITEM)).status).toBe(201);
    await add({ ...ITEM, title: "Entwurf", isPublished: false });
    await add({ ...ITEM, title: "Später", day: "2099-01-01" });
    expect((await call(route.allNews, {})).body.data).toHaveLength(3);
    expect(all("NewsItem").map(({ tenantId }) => tenantId)).toEqual(
      Array(3).fill(OPERATOR)
    );
    expect(all("AuditLog")).toHaveLength(3);
    for (const [person, company] of [
      ["hugo", HOLZ],
      ["dora", DACH],
    ] as const) {
      as(person);
      expect(await news(company)).toMatchObject([{ title: "Neue Suche" }]);
    }
    as("kira");
    const customer = await call(route.news, {}, { company: OPERATOR });
    expect(customer.status).toBe(404);
  });

  it("nobody else writes it", async () => {
    expect(
      (
        await call(
          route.allNews,
          {},
          { method: "POST", company: HOLZ, body: ITEM }
        )
      ).status
    ).toBe(403);
    expect(all("NewsItem")).toEqual([]);
  });

  it("is changed and deleted, and refused with a sentence", async () => {
    as("olga");
    const refused = await add({ ...ITEM, title: "", day: "morgen" });
    expect(refused.status).toBe(400);
    expect(Object.keys(refused.body.fields)).toEqual(["title", "day"]);
    await add(ITEM);
    const newsId = String(all("NewsItem")[0]._id);
    const changed = await call(
      route.oneNews,
      { newsId },
      { method: "PUT", body: { ...ITEM, title: "Bessere Suche" } }
    );
    expect(changed.body.data).toMatchObject([{ title: "Bessere Suche" }]);
    const removed = await call(route.oneNews, { newsId }, { method: "DELETE" });
    expect(removed.body.data).toEqual([]);
    expect(
      (await call(route.oneNews, { newsId }, { method: "DELETE" })).status
    ).toBe(404);
  });
});
