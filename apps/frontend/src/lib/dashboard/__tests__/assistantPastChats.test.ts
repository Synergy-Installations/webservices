/**
 * Earlier conversations, how long they are kept and what the office may
 * read, on the real routes and for every side.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type FakeAnswer,
  fakeClaude,
} from "@com.synergy/frontend-backend-dashboard/assistant/testing/fakeClaude";
import { FEATURE_KEYS } from "@com.synergy/frontend-backend-dashboard/platform/features";
import * as assistantRoute from "../../../app/[locale]/api/dashboard/assistant/route";
import * as chatsRoute from "../../../app/[locale]/api/dashboard/assistant/chats/route";
import * as chatRoute from "../../../app/[locale]/api/dashboard/assistant/chats/[chatId]/route";
import * as downloadRoute from "../../../app/[locale]/api/dashboard/assistant/chats/download/route";
import * as settingsRoute from "../../../app/[locale]/api/dashboard/settings/assistant-keeping/route";
import * as submitKeepingRoute from "../../../app/[locale]/api/dashboard/submits/[id]/assistant-keeping/route";
import * as officeRoute from "../../../app/[locale]/api/dashboard/submits/[id]/assistant-chats/route";
import * as officeChatRoute from "../../../app/[locale]/api/dashboard/submits/[id]/assistant-chats/[chatId]/route";
import { forgetAccount } from "../../../app/[locale]/api/dashboard/_accountDeletion";
import { eventsOf } from "../testing/assistant";
import {
  createWorld,
  HOLZ,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PROJECT,
  type World,
} from "./dailyWorld";

const claude = vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
  return { current: null as any };
});
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/ai/client",
  async (original) => ({
    ...(await original<object>()),
    clientFromEnv: () => claude.current.client,
  })
);
vi.setConfig({ testTimeout: 60_000 });

let world: World;
beforeAll(async () => {
  world = await createWorld();
}, 120_000);

const switches = (...off: string[]) =>
  Object.fromEntries(
    FEATURE_KEYS.filter((key) => !off.includes(key)).map((key) => [
      key,
      true as const,
    ])
  );
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(switches("assistantOfficeReads"));
  await world.setSwitches(switches("assistantOfficeReads"), HOLZ);
});

type Who = Person | [Person, string];
const HANNA: Who = ["hanna", HOLZ];
const at = (submitId?: string | null) =>
  submitId ? `?submitId=${submitId}` : "";

async function ask(
  who: Who,
  text: string,
  {
    submitId,
    ...body
  }: { submitId?: string | null; officeNotice?: boolean } = {}
) {
  claude.current = fakeClaude([
    { text: `Antwort auf ${text}` },
  ] as FakeAnswer[]);
  const { status, response } = await world.call(
    who,
    assistantRoute as any,
    {},
    { query: at(submitId), body: { question: { text, ...body } } }
  );
  if (status === 200) await eventsOf(response);
  return status;
}
const reset = (who: Who, submitId?: string) =>
  world.call(
    who,
    assistantRoute as any,
    {},
    { method: "DELETE", query: at(submitId) }
  );
const list = async (who: Who, query = "") =>
  (await world.call(who, chatsRoute as any, {}, { query })).body.data.chats as {
    id: string;
    title: string;
    project: string | null;
  }[];
const open = (who: Who, chatId: string, options: object = {}) =>
  world.call(who, chatRoute as any, { chatId }, options);

describe("„Frühere Gespräche“", () => {
  it("are there after „Neues Gespräch“, with the name of the project", async () => {
    await ask("karl", "Wann kommt ihr?", { submitId: PROJECT });
    await reset("karl", PROJECT);
    await ask("karl", "Und sonst?", { submitId: PROJECT });
    const [chat, ...others] = await list("karl", at(PROJECT));
    expect(others).toEqual([]);
    expect(chat).toMatchObject({
      title: "Wann kommt ihr?",
      project: expect.stringContaining("Dach Karl"),
    });
    const { body } = await open("karl", chat.id);
    expect(body.data).toMatchObject({
      kept: "Wird behalten, solange das Projekt besteht.",
      isRunning: false,
    });
    expect(JSON.stringify(body.data.messages)).toContain(
      "Antwort auf Wann kommt ihr?"
    );
  });

  it("can be found, renamed, gone on with and deleted by their owner", async () => {
    await ask("otto", "Wo liegt das Kabel?");
    await reset("otto");
    await ask("otto", "Etwas anderes");
    const [{ id }] = await list("otto", "?search=kabel");
    await open("otto", id, { method: "PATCH", body: { title: "Kabel" } });
    expect((await list("otto")).map(({ title }) => title)).toEqual(["Kabel"]);

    const resumed = await open("otto", id, { body: {} });
    expect(resumed.body.data).toEqual({ submitId: null });
    expect((await list("otto")).map(({ title }) => title)).toEqual([
      "Etwas anderes",
    ]);
    const [other] = await list("otto");
    expect((await open("otto", other.id, { method: "DELETE" })).status).toBe(
      200
    );
    expect(await list("otto")).toEqual([]);
  });

  it("are nobody else's business, not even an administrator's", async () => {
    await ask("karl", "Geheim", { submitId: PROJECT });
    await reset("karl", PROJECT);
    const [{ id }] = await list("karl", at(PROJECT));
    for (const who of ["olga", "otto", "mario", "fremd", HANNA] as Who[]) {
      const seen = [
        await open(who, id),
        await open(who, id, { body: {} }),
        await open(who, id, { method: "PATCH", body: { title: "Meins" } }),
        await open(who, id, { method: "DELETE" }),
      ].map(({ status }) => status);
      expect([who, seen]).toEqual([who, [404, 404, 404, 404]]);
      expect(await list(who)).toEqual([]);
    }
    expect((await open("karl", id)).status).toBe(200);
  });

  it("close with the Anfrage to who was taken off it", async () => {
    await ask("mario", "Wo ist das Gerüst?", { submitId: PROJECT });
    await reset("mario", PROJECT);
    const [{ id }] = await list("mario");
    world.get("Submit", PROJECT)!.members = [];
    expect(await list("mario")).toEqual([]);
    expect((await open("mario", id)).status).toBe(404);
    expect((await open("mario", id, { body: {} })).status).toBe(404);
  });

  it("come along as a text, only the own ones", async () => {
    await ask("otto", "Meine Frage");
    await ask("karl", "Fremde Frage", { submitId: PROJECT });
    const { response } = await world.call("otto", downloadRoute as any);
    const text = await response.text();
    expect(text).toContain("Frage: Meine Frage");
    expect(text).toContain("Antwort: Antwort auf Meine Frage");
    expect(text).not.toContain("Fremde Frage");
  });
});

describe("how long they are kept", () => {
  const save = (who: Who, body: object) =>
    world.call(who, settingsRoute as any, {}, { method: "PUT", body });
  const saveOwn = (who: Who, body: object, id = PROJECT) =>
    world.call(
      who,
      submitKeepingRoute as any,
      { id },
      {
        method: "PUT",
        body,
      }
    );
  const ageAll = (days: number) => {
    for (const chat of world.list("AssistantChat")) {
      chat.lastAt = new Date(Date.now() - days * 86_400_000);
    }
  };

  it("is decided by administrators, who are asked before anything goes", async () => {
    for (const who of ["otto", "petra", "mario", "karl"] as Who[]) {
      expect((await save(who, {})).status).toBe(403);
    }
    await ask("otto", "Alt");
    await ask("karl", "Auch alt", { submitId: PROJECT });
    ageAll(400);
    const shorter = { projects: "1y", others: "1y" };
    const question = await save("olga", shorter);
    expect(question.status).toBe(409);
    expect(question.body).toMatchObject({
      code: "CONFIRM_SHORTER",
      count: 2,
    });
    // One more by now: the old number does not count any more.
    await ask("petra", "Noch eine");
    ageAll(400);
    expect((await save("olga", { ...shorter, confirmed: 2 })).body.count).toBe(
      3
    );
    expect(world.list("AssistantChat")[0].expiresAt).not.toBeUndefined();
    expect(
      (await world.call("olga", settingsRoute as any)).body.data
    ).toMatchObject({ projects: "project" });

    expect((await save("olga", { ...shorter, confirmed: 3 })).status).toBe(200);
    for (const { expiresAt } of world.list("AssistantChat")) {
      expect(expiresAt.getTime()).toBeLessThan(Date.now());
    }
    const entry = world
      .list("AuditLog")
      .find(({ label }) => label === "Assistent")!;
    expect(entry.changes).toMatchObject([
      { before: "Solange das Projekt besteht", after: "1 Jahr" },
      { before: "3 Jahre", after: "1 Jahr" },
    ]);
    // Longer again: without a word.
    expect(
      (await save("olga", { projects: "project", others: "7y" })).status
    ).toBe(200);
  });

  it("may be another one for an Anfrage, by who runs it", async () => {
    for (const who of ["otto", "mario", "karl"] as Who[]) {
      expect([who, (await saveOwn(who, { own: "1y" })).status]).toEqual([
        who,
        403,
      ]);
    }
    await ask("karl", "Wann?", { submitId: PROJECT });
    ageAll(50);
    const question = await saveOwn("olga", { own: "30d" });
    expect(question.body).toMatchObject({ count: 1 });
    await saveOwn("olga", { own: "30d", confirmed: 1 });
    const { body } = await world.call(
      "karl",
      assistantRoute as any,
      {},
      { query: at(PROJECT) }
    );
    expect(body.data.kept).toBe(
      "Wird 30 Tage nach der letzten Nachricht gelöscht."
    );
    expect(
      (await world.call("olga", submitKeepingRoute as any, { id: PROJECT }))
        .body.data
    ).toEqual({ own: "30d", company: "project" });
    expect(
      world
        .list("AuditLog")
        .some(({ changes }) => changes[0].after === "30 Tage")
    ).toBe(true);
    // In another company nothing of this can be reached.
    expect((await saveOwn(HANNA, { own: "7y" })).status).toBe(403);
  });
});

describe("„Das Büro darf Gespräche zu Projekten lesen“", () => {
  const listed = (who: Who, id = PROJECT) =>
    world.call(who, officeRoute as any, { id });
  const read = (who: Who, chatId: string, id = PROJECT) =>
    world.call(who, officeChatRoute as any, { id, chatId });
  const switchOn = () => world.setSwitches(switches());
  const notice = async (who: Who, submitId?: string) =>
    (await world.call(who, assistantRoute as any, {}, { query: at(submitId) }))
      .body.data.officeReads;

  it("shows nothing while it is off, whatever the browser says", async () => {
    await ask("karl", "Ohne", { submitId: PROJECT, officeNotice: true });
    expect(await notice("karl", PROJECT)).toBe(false);
    expect((await listed("olga")).status).toBe(404);
    await switchOn();
    expect(await notice("karl", PROJECT)).toBe(true);
    expect((await listed("olga")).body.data).toEqual([]);
  });

  it("shows what was asked below the notice, and writes that down", async () => {
    await ask("karl", "Vor dem Hinweis", { submitId: PROJECT });
    await switchOn();
    // A page from before, without the notice.
    await ask("karl", "Alte Seite", { submitId: PROJECT });
    await ask("karl", "Mit Hinweis", {
      submitId: PROJECT,
      officeNotice: true,
    });
    const { body } = await listed("olga");
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({ name: "Karl Muster", questions: 1 });

    const chat = await read("olga", body.data[0].id);
    const text = JSON.stringify(chat.body.data);
    expect(text).toContain("Antwort auf Mit Hinweis");
    expect(text).not.toMatch(/Vor dem Hinweis|Alte Seite/);
    const reading = () =>
      world
        .list("AuditLog")
        .filter(
          ({ changes }) =>
            changes[0].key === "Gespräch mit dem Assistenten gelesen"
        );
    expect(reading()).toHaveLength(1);
    expect(String(reading()[0].actor.dbUserId)).toBe(PEOPLE.olga._id);
    expect(reading()[0].changes[0].after).toBe("Karl Muster");
    await read("olga", body.data[0].id);
    expect(reading()).toHaveLength(2);
  });

  it("is for administrators of the company only", async () => {
    await switchOn();
    await ask("mario", "Mit Hinweis", {
      submitId: PROJECT,
      officeNotice: true,
    });
    const [{ id }] = (await listed("olga")).body.data;
    for (const who of ["otto", "petra", "karl", "mario", HANNA] as Who[]) {
      expect([who, (await listed(who)).status]).toEqual([who, 403]);
      expect([who, (await read(who, id)).status]).toEqual([who, 403]);
    }
    // By its id it cannot be had through another Anfrage.
    expect((await read("olga", id, OTHER_PROJECT)).status).toBe(404);
    // Off again: nobody reads it.
    await world.setSwitches(switches("assistantOfficeReads"));
    expect((await read("olga", id)).status).toBe(404);
  });

  it("never counts for conversations without a project", async () => {
    await switchOn();
    expect(await notice("otto")).toBe(false);
    await ask("otto", "Nur für mich", { officeNotice: true });
    expect(world.list("AssistantChat")[0].noticed).toEqual([]);
  });
});

describe("an account that is deleted", () => {
  it("takes every conversation with it, in every company", async () => {
    await world.setSwitches(switches());
    await ask("karl", "Eins", { submitId: PROJECT, officeNotice: true });
    await reset("karl", PROJECT);
    await ask("karl", "Zwei", { submitId: PROJECT });
    await ask("otto", "Bleibt");
    // What a company could still read after they had left it.
    const [aside] = world.list("AssistantPastChat");
    world.put("AssistantPastChat", {
      ...aside,
      _id: undefined,
      tenantId: HOLZ,
      leftAt: new Date(),
    });
    await forgetAccount("clerk_karl");
    expect(world.list("AssistantPastChat")).toEqual([]);
    expect(world.list("AssistantChat").map(({ title }) => title)).toEqual([
      "Bleibt",
    ]);
  });
});
