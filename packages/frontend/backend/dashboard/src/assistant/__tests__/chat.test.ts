import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);

import { useMemoryDb } from "../../calendar/__tests__/memoryDb";
import AssistantChat from "../../db/models/assistantChat";
import AssistantPastChat from "../../db/models/assistantPastChat";
import AssistantUpload from "../../db/models/assistantUpload";
import CompanySetup from "../../db/models/companySetup";
import Submit from "../../db/models/submit";
import { runChat } from "../chatRun";
import {
  type ChatPlace,
  decideProposal,
  MAX_CONTEXT_TOKENS,
  openChat,
  readChat,
  stopChat,
} from "../chatStore";
import type { AssistantEvent } from "../events";
import { NOTES } from "../history";
import { putAside } from "../pastChats";
import { proposalAction } from "../proposalRoutes";
import type { Assistant } from "../run";
import { type FakeAnswer, fakeClaude } from "../testing/fakeClaude";
import { proposeTool } from "../tool";

const ID = "0123456789abcdef01234567";
const ANNA = "0000000000000000000000a1";
const EVA = "0000000000000000000000a2";
const PLACE: ChatPlace = { ownerId: ANNA, submitId: ID };

const db = useMemoryDb([
  AssistantChat,
  AssistantPastChat,
  AssistantUpload,
  CompanySetup,
  Submit,
]);

const writeMessage = proposeTool({
  name: "nachricht_vorschlagen",
  description: "Schlägt eine Nachricht vor.",
  input: z.object({ text: z.string() }),
  status: "Schreibt eine Nachricht …",
  run: async ({ text }, _context: null) => ({
    title: "Nachricht schreiben",
    lines: [
      {
        label: "Text",
        value: text,
        edit: { field: "message", type: "longText" as const },
      },
    ],
    action: proposalAction(
      "chatMessage",
      { submitId: ID, chatId: ID },
      { message: text }
    ),
  }),
});
const removeAnfrage = proposeTool({
  name: "loeschen",
  description: "Schlägt vor, die Anfrage zu löschen.",
  input: z.object({}),
  status: "Sieht nach …",
  run: async (_input, _context: null) => ({
    title: "Anfrage löschen",
    lines: [{ label: "Anfrage", value: "Dach" }],
    meaning: {
      what: "Die Anfrage ist weg.",
      who: "Betroffen sind alle im Projekt.",
      undo: "Rückgängig geht das nicht.",
    },
    action: proposalAction("remove_submit", { submitId: ID }),
  }),
});
const ASSISTANT = {
  feature: "dashboardAssistant",
  system: "Du hilfst dem Büro.",
  tools: [writeMessage, removeAnfrage],
  effort: "low",
} as const satisfies Assistant<null>;

const proposing = (text: string): FakeAnswer => ({
  text: "Ich bereite das vor.",
  calls: [{ name: "nachricht_vorschlagen", input: { text } }],
});

async function ask(
  text: string | null,
  answers: FakeAnswer[],
  over: Partial<Parameters<typeof runChat<null>>[0]> = {}
) {
  const claude = fakeClaude(answers);
  const events: AssistantEvent[] = [];
  const mayAsk = vi.fn(async (_: { isNew: boolean }) => true);
  await runChat<null>({
    place: PLACE,
    question: text === null ? null : { text },
    assistant: ASSISTANT,
    context: null,
    emit: (event) => void events.push(event),
    ...over,
    deps: {
      client: claude.client,
      meter: { record: async () => {} },
      mayAsk,
      ...over.deps,
    },
  });
  return { ...claude, events, mayAsk, last: events[events.length - 1] };
}

/** The document itself, so a test can also change it. */
const stored = (): any => Array.from(db.of("AssistantChat").values())[0];
const texts = async (place = PLACE) =>
  (await readChat(place)).messages.map(({ role, parts, note }) =>
    [
      role,
      ...parts.map((part) =>
        part.type === "text"
          ? part.text
          : part.type === "proposal"
            ? `<${part.proposal.id} ${part.proposal.state}>`
            : `<${part.type}>`
      ),
      ...(note ? [`(${note})`] : []),
    ].join(" | ")
  );

beforeEach(() => {
  db.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a conversation", () => {
  it("is stored for its owner and its Anfrage only", async () => {
    const { last, mayAsk } = await ask("Was ist neu?", [{ text: "Nichts." }]);
    expect(last).toEqual({ type: "done" });
    expect(mayAsk.mock.calls[0][0]).toMatchObject({ isNew: true });
    expect(await texts()).toEqual([
      "user | Was ist neu?",
      "assistant | Nichts.",
    ]);
    expect(await texts({ ownerId: EVA, submitId: ID })).toEqual([]);
    expect(await texts({ ownerId: ANNA, submitId: null })).toEqual([]);
    expect(stored().run).toBeNull();
    // As long as the project is there: nothing for Mongo to delete.
    expect(stored().expiresAt).toBeNull();
  });

  it("goes on where it was, with the history of the server", async () => {
    await ask("Was ist neu?", [{ text: "Nichts." }]);
    const { requests } = await ask("Und gestern?", [{ text: "Auch nichts." }]);
    expect(requests[0].messages.map(({ role }: any) => role)).toEqual([
      ...["user", "system", "assistant", "user", "system"],
    ]);
    expect(requests[0].messages[4].content[0].text).toContain("Jetzt ist ");
    expect((await texts()).length).toBe(4);
  });

  it("does not give Claude phone numbers from a question", async () => {
    const { requests } = await ask("Ruf 0664 9876543 an", [{ text: "Nein." }]);
    expect(JSON.stringify(requests)).not.toContain("9876543");
    expect(JSON.stringify(stored())).not.toContain("9876543");
  });

  it("starts anew with „Neues Gespräch“", async () => {
    await ask("Was ist neu?", [{ text: "Nichts." }]);
    await putAside(PLACE);
    expect(await readChat(PLACE)).toEqual({
      messages: [],
      state: "ready",
      isFull: false,
    });
  });

  it("asks for a new one when it has become too long", async () => {
    await ask("Eins", [{ text: "Ja.", usage: { input_tokens: 1 } }]);
    stored().contextTokens = MAX_CONTEXT_TOKENS + 1;
    const { last, requests } = await ask("Zwei", []);
    expect(last).toMatchObject({ code: "chat_full" });
    expect(requests).toHaveLength(0);
    expect(stored().run).toBeNull();
    expect((await readChat(PLACE)).isFull).toBe(true);
  });

  it("asks nothing above the limit", async () => {
    const { last, requests } = await ask("Eins", [], {
      deps: { mayAsk: async () => false },
    });
    expect(last).toMatchObject({ code: "limit_reached" });
    expect(requests).toHaveLength(0);
    expect(db.all(AssistantChat)).toEqual([]);
  });

  it("goes on after an error without asking twice", async () => {
    const failed = await ask("Was ist neu?", [{ error: { status: 529 } }]);
    expect(failed.last).toMatchObject({ code: "no_answer", retry: true });
    expect((await readChat(PLACE)).state).toBe("open");
    const again = await ask(null, [{ text: "Nichts." }]);
    expect(again.mayAsk.mock.calls[0][0]).toMatchObject({ isNew: false });
    expect(await texts()).toEqual([
      "user | Was ist neu?",
      "assistant | Nichts.",
    ]);
  });
});

describe("what the company wrote for the assistant", () => {
  const RULES = "Wir montieren nie am Freitag. Büro: 0664 123 45 67.";
  const askWith = (text: string, background: string) =>
    ask(null, [{ text: "Gut." }], { question: { text, background } });
  const times = (request: any, text: string) =>
    JSON.stringify(request.messages).split(text).length - 1;

  it("goes into a conversation once, as material, without numbers", async () => {
    const first = await askWith("Wann?", RULES);
    const { messages } = first.requests[0];
    expect(JSON.stringify(messages)).toMatch(
      /<material>(?:(?!<\/material>).)*nie am Freitag/
    );
    expect(JSON.stringify(messages)).not.toContain("0664");
    expect(JSON.stringify(first.requests[0].system)).not.toContain("Freitag");
    const second = await askWith("Und sonst?", RULES);
    expect(times(second.requests[0], "nie am Freitag")).toBe(1);
  });

  it("goes in again after somebody has changed it", async () => {
    await askWith("Wann?", RULES);
    const next = await askWith("Und jetzt?", "Wir montieren auch am Freitag.");
    expect(times(next.requests[0], "auch am Freitag")).toBe(1);
  });
});

describe("one answer at a time", () => {
  it("a second question at the same time is told to wait", async () => {
    let release: () => void = () => {};
    const waiting = new Promise<void>((resolve) => (release = resolve));
    const first = ask("Eins", [{ text: "Ja.", before: () => waiting }]);
    await vi.waitFor(() => expect(stored()?.run).toBeTruthy());
    expect((await readChat(PLACE)).state).toBe("running");
    const second = await ask("Zwei", []);
    expect(second.events).toEqual([
      { type: "error", code: "busy", retry: true },
    ]);
    release();
    expect((await first).last).toEqual({ type: "done" });
    expect(await texts()).toEqual(["user | Eins", "assistant | Ja."]);
  });

  it("is free again before the browser hears the end", async () => {
    let runAtTheEnd: unknown = "none";
    await ask("Eins", [{ text: "Ja." }], {
      emit: (event) => {
        if (event.type === "done") runAtTheEnd = stored().run;
      },
    });
    expect(runAtTheEnd).toBeNull();
  });

  it("a lock left behind ends by itself", async () => {
    await openChat(PLACE);
    expect(await openChat(PLACE)).toBeNull();
    stored().run.until = new Date(Date.now() - 1);
    expect(await openChat(PLACE)).not.toBeNull();
  });

  it("who has lost the lock adds nothing", async () => {
    const chat = await openChat(PLACE);
    await putAside(PLACE);
    await openChat(PLACE);
    await expect(chat!.append({ messages: [] })).rejects.toThrow("CHAT_LOST");
    await chat!.close();
    expect(stored().run).not.toBeNull();
  });

  it("„Anhalten“ stores what is there; the next question works", async () => {
    const running = ask("Erzähl", [{ text: "Es war einmal", hangs: true }]);
    await vi.waitFor(() => expect(stored()?.messages).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    await stopChat(PLACE);
    expect((await running).last).toEqual({ type: "done", note: "stopped" });
    expect(await texts()).toEqual([
      "user | Erzähl",
      "assistant | Es war einmal | (stopped)",
    ]);
    expect(JSON.stringify(await readChat(PLACE))).not.toContain(NOTES.stopped);
    expect((await ask("Weiter", [{ text: "Gern." }])).last.type).toBe("done");
  });
});

describe("cards", () => {
  const propose = () =>
    ask("Schreib Eva", [proposing("Hallo Eva"), { text: "Bitte prüfen." }]);

  it("are stored open and shown where Claude made them", async () => {
    const { events } = await propose();
    expect(events.map(({ type }) => type)).toContain("proposal");
    expect(await texts()).toEqual([
      "user | Schreib Eva",
      "assistant | Ich bereite das vor. | <v1 open> | Bitte prüfen.",
    ]);
  });

  it("run once, with the changes of the person", async () => {
    await propose();
    const result = await decideProposal(PLACE, {
      id: "v1",
      to: "running",
      values: { message: "Liebe Eva" },
    });
    expect(result).toMatchObject({
      proposal: {
        state: "running",
        action: { body: { message: "Liebe Eva" } },
        lines: [{ value: "Liebe Eva" }],
      },
    });
    await decideProposal(PLACE, { id: "v1", to: "done" });
    for (const to of ["running", "rejected", "failed"] as const) {
      expect(await decideProposal(PLACE, { id: "v1", to })).toEqual({
        problem: "Das ist schon entschieden.",
      });
    }
    expect((await texts())[1]).toContain("<v1 done>");
  });

  it("run once, also if two windows click at the same moment", async () => {
    await propose();
    const before = await AssistantChat.findOne({}).lean();
    vi.spyOn(AssistantChat, "findOne").mockReturnValueOnce({
      lean: async () => {
        // The other window is faster than our write.
        stored().proposals[0].state = "running";
        return before;
      },
    } as never);
    expect(await decideProposal(PLACE, { id: "v1", to: "running" })).toEqual({
      problem: "Das ist schon entschieden.",
    });
  });

  it("belong to their owner", async () => {
    await propose();
    expect(
      await decideProposal(
        { ownerId: EVA, submitId: ID },
        { id: "v1", to: "running" }
      )
    ).toEqual({ problem: "Diesen Vorschlag gibt es nicht mehr." });
  });

  it("may be tried again after an error, also without an answer", async () => {
    await propose();
    await decideProposal(PLACE, { id: "v1", to: "running" });
    await decideProposal(PLACE, { id: "v1", to: "failed", reason: "Belegt." });
    expect(
      await decideProposal(PLACE, { id: "v1", to: "running" })
    ).toHaveProperty("proposal");
    // The window was closed before the answer came.
    const later = Date.now() + 61_000;
    const { messages } = await readChat(PLACE, later);
    expect(JSON.stringify(messages)).toContain("Unklar, ob es geklappt hat");
    expect(
      await decideProposal(PLACE, { id: "v1", to: "running" }, later)
    ).toHaveProperty("proposal");
  });

  it("ask a second time before they delete, whatever the browser does", async () => {
    await ask("Lösch die Anfrage", [
      { calls: [{ name: "loeschen", input: {} }] },
      { text: "Bitte prüfen." },
    ]);
    expect(await decideProposal(PLACE, { id: "v1", to: "running" })).toEqual({
      problem: "Bitte noch einmal bestätigen.",
    });
    expect((await texts())[1]).toContain("<v1 open>");
    expect(
      await decideProposal(PLACE, { id: "v1", to: "running", confirmed: true })
    ).toMatchObject({ proposal: { state: "running" } });
  });

  it("tell Claude once what became of them, reasons as material", async () => {
    await propose();
    await decideProposal(PLACE, { id: "v1", to: "running" });
    await decideProposal(PLACE, {
      id: "v1",
      to: "failed",
      reason: "Chat mit Frau Muster ist zu.",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const { requests } = await ask("Und?", [{ text: "Schade." }]);
    const [question, news] = requests[0].messages.slice(-2);
    expect(news.role).toBe("system");
    expect(news.content[0].text).toContain("Vorschlag v1: fehlgeschlagen.");
    expect(news.content[0].text).not.toContain("Muster");
    expect(question.content[1].text).toMatch(/<material>[\s\S]*Frau Muster/);
    expect((await texts())[2]).toBe("user | Und?");

    const next = await ask("Sonst noch etwas?", [{ text: "Nein." }]);
    const all = next.requests[0].messages;
    expect(JSON.stringify(all.slice(-2))).not.toContain("v1");
  });

  it("get numbers that go on", async () => {
    await propose();
    await ask("Noch eine", [proposing("Hallo Max"), { text: "Da." }]);
    expect(stored().proposals.map(({ id }: any) => id)).toEqual(["v1", "v2"]);
  });
});

describe("files with a question", () => {
  it("are references in the history, problems are told", async () => {
    const { requests } = await ask(null, [{ text: "Ein Zählerkasten." }], {
      question: {
        text: "Was ist das?",
        files: [
          { id: "a", name: "foto.jpg", mediaType: "image/jpeg" },
          { id: "b", name: "film.mp4", mediaType: "video/mp4" },
        ],
      },
      loadFile: async () => Buffer.from("bild"),
    });
    const [question, news] = requests[0].messages;
    expect(question.content.map(({ type }: any) => type)).toEqual([
      "text",
      "image",
    ]);
    expect(news.content[0].text).toContain("Datei 2 von 2: Lesbar sind nur");
    expect(await texts()).toEqual([
      "user | Was ist das? | <file>",
      "assistant | Ein Zählerkasten.",
    ]);
  });
});
