import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AiCall } from "../../ai/usage";
import type { AssistantEvent } from "../events";
import { fileShelf } from "../files";
import {
  filesIn,
  type HistoryMessage,
  NOTES,
  questionMessages,
} from "../history";
import { proposalAction } from "../proposalRoutes";
import { type Assistant, runAssistant, type RunStep } from "../run";
import { type FakeAnswer, fakeClaude } from "../testing/fakeClaude";
import { AREA_TOOL, areaTool, proposeTool, readTool, ToolError } from "../tool";

const ID = "0123456789abcdef01234567";

interface Context {
  seen: unknown[];
  slow?: () => Promise<void>;
}

const readNews = readTool({
  name: "nachrichten_lesen",
  description: "Liest die neuen Nachrichten.",
  input: z.object({ days: z.number().int().min(1).max(30) }),
  status: "Liest Nachrichten …",
  run: async (input, context: Context) => {
    context.seen.push(input);
    await context.slow?.();
    return { data: [{ from: "Anna Muster", text: "Ruf an: 0664 1234567" }] };
  },
});
const lookAt = readTool({
  name: "datei_lesen",
  description: "Liest eine Datei.",
  input: z.object({ id: z.string() }),
  status: "Liest eine Datei …",
  run: async ({ id }, _context: Context) => ({
    data: "Plan",
    files: [{ id, name: "plan.pdf", mediaType: "application/pdf" }],
  }),
});
const broken = readTool({
  name: "kaputt",
  description: "Geht nie.",
  input: z.object({ known: z.boolean() }),
  status: "Sucht …",
  run: async ({ known }, _context: Context) => {
    throw known
      ? new ToolError("Diese Anfrage gibt es nicht.")
      : new Error("mongodb://geheim");
  },
});
const newTask = proposeTool({
  name: "aufgabe_vorschlagen",
  description: "Schlägt eine Aufgabe vor.",
  input: z.object({ titles: z.array(z.string()) }),
  status: "Bereitet einen Vorschlag vor …",
  run: async ({ titles }, _context: Context) =>
    titles.map((title) => ({
      title: "Aufgabe anlegen",
      lines: [{ label: "Aufgabe", value: title }],
      action: proposalAction(
        "taskAdd",
        { submitId: ID, stepId: ID },
        { title }
      ),
    })),
});

const ASSISTANT: Assistant<Context> = {
  feature: "dashboardAssistant",
  system: "Du hilfst dem Büro.",
  tools: [readNews, lookAt, broken, newTask],
  effort: "low",
};

const ask = (text: string, before: HistoryMessage[] = []) => [
  ...before,
  ...questionMessages(before, { text, situation: ["Heute ist der 4.1.2027."] }),
];

/** One run with everything it did. */
async function answer(
  answers: FakeAnswer[],
  over: Partial<Parameters<typeof runAssistant<Context>>[0]> = {}
) {
  const claude = fakeClaude(answers);
  const events: AssistantEvent[] = [];
  const steps: RunStep[] = [];
  const calls: AiCall[] = [];
  const context: Context = { seen: [] };
  const messages = over.messages ?? ask("Was ist neu?");
  const end = await runAssistant<Context>({
    assistant: ASSISTANT,
    context,
    messages,
    emit: (event) => void events.push(event),
    save: async (step) => void steps.push(step),
    whenTimeIsUp: "continue",
    ...over,
    deps: {
      client: claude.client,
      meter: { record: async (call) => void calls.push(call) },
      ...over.deps,
    },
  });
  // What the browser shows in the end.
  const shown = events.reduce(
    (text, event) =>
      event.type === "text"
        ? text + event.text
        : event.type === "retract"
          ? text.slice(0, text.length - event.chars)
          : text,
    ""
  );
  return {
    ...claude,
    end,
    events,
    steps,
    calls,
    shown,
    context: (over.context as Context) ?? context,
    history: [...messages, ...steps.flatMap((step) => step.messages)],
    types: events
      .map(({ type }) => type)
      .filter((type, index, all) => type !== "text" || all[index - 1] !== type),
  };
}

const last = (history: readonly HistoryMessage[]) =>
  history[history.length - 1];
const textOf = (message: HistoryMessage) =>
  message.content.map((block: any) => block.text ?? "").join("");
const resultsOf = (message: HistoryMessage) => message.content as any[];

/** The rules of the API for the order of messages. */
function expectValid(history: readonly HistoryMessage[]) {
  history.forEach(({ role, content }, index) => {
    expect(content.length).toBeGreaterThan(0);
    const next = history[index + 1];
    if (role === "system") {
      expect(history[index - 1]?.role).toBe("user");
      if (next) expect(next.role).toBe("assistant");
    }
    const calls = content.filter((block) => block.type === "tool_use") as any[];
    if (calls.length) {
      expect(next.role).toBe("user");
      expect(resultsOf(next).map((block) => block.tool_use_id)).toEqual(
        calls.map((call) => call.id)
      );
    }
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a question without tools", () => {
  it("streams the answer, stores it and counts one call", async () => {
    const run = await answer([{ text: "Guten Morgen, alles ruhig." }]);
    expect(run.end).toBe("done");
    expect(run.shown).toBe("Guten Morgen, alles ruhig.");
    expect(run.types).toEqual(["text", "done"]);
    expect(textOf(last(run.history))).toBe("Guten Morgen, alles ruhig.");
    expectValid(run.history);
    expect(run.steps[0].contextTokens).toBe(150);
    expect(run.calls).toEqual([
      {
        feature: "dashboardAssistant",
        ok: true,
        followUp: false,
        inputTokens: 100,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 50,
        cost: 2,
      },
    ]);
  });

  it("asks the way this model wants to be asked", async () => {
    const { requests, headers } = await answer([{ text: "Ja." }]);
    const [body] = requests;
    expect(body).toMatchObject({
      model: "claude-opus-5-6",
      stream: true,
      output_config: { effort: "low" },
      thinking: {
        type: "adaptive",
        block_binding: { prefix_mismatch_behavior: "drop_block" },
      },
      fallbacks: "default",
      tool_choice: { type: "auto" },
      cache_control: { type: "ephemeral" },
    });
    expect(body.system).toHaveLength(1);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(body.system[0].text).toContain("Du hilfst dem Büro.");
    for (const name of ["temperature", "top_p", "top_k", "budget_tokens"]) {
      expect(JSON.stringify(body)).not.toContain(name);
    }
    expect(headers[0].get("anthropic-beta")).toContain(
      "server-side-fallback-2026-07-01"
    );
    expect(headers[0].get("anthropic-beta")).toContain(
      "thinking-binding-controls-2026-08-01"
    );
    // News of the application come as a system message, after the question.
    expect(body.messages.map(({ role }: any) => role)).toEqual([
      "user",
      "system",
    ]);
    expect(body.system[0].text).not.toContain("4.1.2027");
  });

  it("does nothing if the question already has its answer", async () => {
    const before = await answer([{ text: "Ja." }]);
    const again = await answer([], { messages: before.history });
    expect(again.end).toBe("done");
    expect(again.requests).toHaveLength(0);
  });
});

describe("tools", () => {
  it("run together, and Claude goes on with their results", async () => {
    const run = await answer([
      {
        text: "Ich schaue nach.",
        calls: [
          { name: "nachrichten_lesen", input: { days: 2 } },
          { name: "nachrichten_lesen", input: { days: 9 } },
        ],
      },
      { text: "Eine Nachricht von Anna." },
    ]);
    expect(run.context.seen).toEqual([{ days: 2 }, { days: 9 }]);
    // The same status only once.
    expect(run.types).toEqual(["text", "status", "text", "done"]);
    expect(run.shown).toBe("Ich schaue nach.\n\nEine Nachricht von Anna.");
    expectValid(run.history);
    expect(run.steps).toHaveLength(2);
    expect(run.calls.map(({ followUp }) => followUp)).toEqual([false, true]);
  });

  it("give Claude marked material without contact data", async () => {
    const run = await answer([
      { calls: [{ name: "nachrichten_lesen", input: { days: 2 } }] },
      { text: "Anna bittet um Rückruf." },
    ]);
    const [result] = resultsOf(run.steps[0].messages[1]);
    expect(result.content[0].text).toMatch(/^<material>[\s\S]*<\/material>$/);
    expect(result.content[0].text).toContain("Anna Muster");
    expect(JSON.stringify(run.requests)).not.toContain("1234567");
    expect(result.content[0].text).toContain("[Telefon]");
  });

  it("answer wrong input with a sentence, without running", async () => {
    const run = await answer([
      {
        calls: [
          { name: "nachrichten_lesen", input: { days: "viele" } },
          { name: "gibt_es_nicht" },
        ],
      },
      { text: "Das ging nicht." },
    ]);
    expect(run.context.seen).toEqual([]);
    const results = resultsOf(run.steps[0].messages[1]);
    expect(results.map(({ is_error }) => is_error)).toEqual([true, true]);
    expect(results[0].content[0].text).toContain("days");
    expect(run.end).toBe("done");
  });

  it("never pass on a raw error", async () => {
    const run = await answer([
      {
        calls: [
          { name: "kaputt", input: { known: true } },
          { name: "kaputt", input: { known: false } },
        ],
      },
      { text: "Leider." },
    ]);
    const [known, unknown] = resultsOf(run.steps[0].messages[1]);
    expect(known.content[0].text).toBe("Diese Anfrage gibt es nicht.");
    expect(unknown.content[0].text).toBe("Das hat gerade nicht geklappt.");
    expect(JSON.stringify([run.events, run.history])).not.toContain("geheim");
  });

  it("are left out when the reason is not tool_use", async () => {
    const run = await answer([
      {
        text: "Fertig.",
        calls: [{ name: "nachrichten_lesen", input: { days: 1 } }],
        stop: "end_turn",
      },
    ]);
    expect(run.context.seen).toEqual([]);
    expect(run.end).toBe("done");
    expect(JSON.stringify(run.history)).not.toContain("tool_use");
  });
});

describe("proposals", () => {
  it("become cards after they are stored, and change nothing", async () => {
    const order: string[] = [];
    const run = await answer(
      [
        {
          calls: [
            {
              name: "aufgabe_vorschlagen",
              input: { titles: ["Gerüst bestellen", "Kabel holen"] },
            },
          ],
        },
        { text: "Zwei Vorschläge liegen bereit." },
      ],
      {
        nextProposal: 4,
        emit: (event) => void order.push(event.type),
        save: async (step) => void order.push(`saved ${step.proposals.length}`),
      }
    );
    expect(order.indexOf("saved 2")).toBeLessThan(order.indexOf("proposal"));
    expect(run.end).toBe("done");

    const again = await answer([
      {
        calls: [{ name: "aufgabe_vorschlagen", input: { titles: ["Gerüst"] } }],
      },
      { text: "Bitte bestätigen." },
    ]);
    const [proposal] = again.steps[0].proposals;
    expect(proposal).toEqual({
      id: "v1",
      title: "Aufgabe anlegen",
      lines: [{ label: "Aufgabe", value: "Gerüst" }],
      action: {
        method: "POST",
        path: `/api/dashboard/submits/${ID}/steps/${ID}/tasks`,
        body: { title: "Gerüst" },
      },
      state: "open",
    });
    const [result] = resultsOf(again.steps[0].messages[1]);
    expect(result.content[0].text).toBe(
      "Der Person zur Bestätigung vorgelegt: v1. Es ist noch nichts geändert."
    );
  });

  it("outside the fixed list never reach the person", async () => {
    const bad = proposeTool({
      name: "loeschen",
      description: "Darf es nicht geben.",
      input: z.object({}),
      status: "…",
      run: async () => ({
        title: "Löschen",
        lines: [],
        action: {
          method: "POST" as const,
          path: `/api/dashboard/submits/${ID}/offers/${ID}/action`,
          body: {},
        },
      }),
    });
    const run = await answer(
      [{ calls: [{ name: "loeschen" }] }, { text: "Das geht nicht." }],
      { assistant: { ...ASSISTANT, tools: [bad] } }
    );
    expect(run.types).not.toContain("proposal");
    expect(run.steps[0].proposals).toEqual([]);
  });
});

describe("tools of an area", () => {
  const readMoney = {
    ...readTool({
      name: "geld_lesen",
      description: "Liest Rechnungen.",
      input: z.object({}),
      status: "Liest Rechnungen …",
      run: async (_input, _context: Context) => ({ data: "Zwei sind offen." }),
    }),
    area: "geld",
  };
  const own = [readNews, readMoney];
  const withAreas: Assistant<Context> = {
    ...ASSISTANT,
    tools: [
      ...own,
      areaTool({ geld: "Rechnungen, Zahlungen", abo: "Paket" }, own),
    ],
  };
  const opening = { name: AREA_TOOL, input: { bereiche: ["geld"] } };

  it("wait outside of the request until Claude opens the area", async () => {
    const run = await answer(
      [
        { calls: [opening] },
        { calls: [{ name: "geld_lesen", input: {} }] },
        { text: "Zwei." },
      ],
      { assistant: withAreas }
    );
    expect(run.shown).toBe("Zwei.");
    const { tools } = run.requests[0];
    expect(
      tools.map(({ name, defer_loading }: any) => [name, !!defer_loading])
    ).toEqual([
      [AREA_TOOL, false],
      ["geld_lesen", true],
      ["nachrichten_lesen", false],
    ]);
    // Only what there is: „abo“ has no tool here.
    expect(JSON.stringify(tools[0])).not.toContain("abo");
    // The definitions stay the same, or the cache of the conversation is lost.
    run.requests.forEach((request: any) =>
      expect(request.tools).toEqual(tools)
    );
    expect(resultsOf(run.steps[0].messages[1])[0].content).toEqual([
      { type: "tool_reference", tool_name: "geld_lesen" },
    ]);
    expectValid(run.history);
  });

  it("does not open what this side does not have", async () => {
    const run = await answer(
      [
        { calls: [{ name: AREA_TOOL, input: { bereiche: ["betreiber"] } }] },
        { text: "Das geht hier nicht." },
      ],
      { assistant: withAreas }
    );
    const [result] = resultsOf(run.steps[0].messages[1]);
    expect(result.is_error).toBe(true);
    expect(JSON.stringify(result)).not.toContain("tool_reference");
  });

  it("are not named any more once the person has lost them", async () => {
    const first = await answer([{ calls: [opening] }, { text: "Bereit." }], {
      assistant: withAreas,
    });
    // The switch is off now, or the right is gone.
    const later = await answer([{ text: "Dafür fehlt hier das Recht." }], {
      messages: ask("Was ist offen?", first.history),
    });
    const [{ messages }] = later.requests;
    expect(JSON.stringify(messages)).not.toContain("tool_reference");
    expect(JSON.stringify(messages)).toContain(
      "Diese Werkzeuge gibt es nicht mehr."
    );
  });
});

describe("the history", () => {
  it("is only ever extended, and the rest of a request stays the same", async () => {
    const first = await answer([
      { calls: [{ name: "nachrichten_lesen", input: { days: 2 } }] },
      {
        text: "Bitte.",
        calls: [{ name: "kaputt", input: { known: true } }],
      },
      { text: "Mehr gibt es nicht." },
    ]);
    const second = await answer([{ text: "Gern." }], {
      messages: ask("Danke", first.history),
    });
    const requests = [...first.requests, ...second.requests];
    requests.slice(1).forEach((request, index) => {
      const before = requests[index];
      expect(JSON.stringify(request.tools)).toBe(JSON.stringify(before.tools));
      expect(request.system).toEqual(before.system);
      expect(
        JSON.stringify(request.messages.slice(0, before.messages.length))
      ).toBe(JSON.stringify(before.messages));
    });
    // Thinking goes back as it came.
    expect(JSON.stringify(second.requests[0])).toContain("signature-1");
    expect(requests[0].tools.map(({ name }: any) => name)).toEqual([
      "aufgabe_vorschlagen",
      "datei_lesen",
      "kaputt",
      "nachrichten_lesen",
    ]);
  });

  it("drops the work of a model that refused halfway", async () => {
    const run = await answer([
      {
        content: [
          { type: "thinking", thinking: "", signature: "refused" },
          { type: "text", text: "Zuerst " },
          {
            type: "tool_use",
            id: "old",
            name: "nachrichten_lesen",
            input: { days: 1 },
          },
          {
            type: "fallback",
            from: { model: "claude-opus-5-6" },
            to: { model: "claude-opus-5" },
          },
          { type: "text", text: "schaue ich nach." },
          {
            type: "tool_use",
            id: "new",
            name: "nachrichten_lesen",
            input: { days: 5 },
          },
        ],
        stop: "tool_use",
      },
      { text: "Fertig." },
    ]);
    expect(run.context.seen).toEqual([{ days: 5 }]);
    expect(run.steps[0].messages[0].content.map(({ type }) => type)).toEqual([
      "text",
      "fallback",
      "text",
      "tool_use",
    ]);
    expectValid(run.history);
  });

  it("holds files as references and sends the same content each time", async () => {
    const load = vi.fn(async () => Buffer.from("%PDF-1.7"));
    const run = await answer(
      [
        { calls: [{ name: "datei_lesen", input: { id: "f1" } }] },
        { text: "Ein Plan." },
      ],
      { files: fileShelf(load, []) }
    );
    const data = Buffer.from("%PDF-1.7").toString("base64");
    expect(JSON.stringify(run.requests[1])).toContain(data);
    expect(JSON.stringify(run.history)).not.toContain(data);
    expect(load).toHaveBeenCalledTimes(1);

    // Gone later: a fixed note, for good.
    const files = filesIn(run.history);
    expect(files).toHaveLength(1);
    const shelf = fileShelf(async () => Buffer.from("other"), files);
    const later = await answer([{ text: "Ja." }], {
      messages: ask("Und?", run.history),
      files: shelf,
    });
    expect(JSON.stringify(later.requests[0])).toContain("nicht mehr verfügbar");
    expect(shelf.gone()).toEqual(["f1"]);
    const back = fileShelf(load, files, shelf.gone());
    expect(await back.contentOf(files[0])).toMatchObject({ type: "text" });
  });
});

describe("how an answer can end", () => {
  it("too long: what is there stays", async () => {
    const run = await answer([{ text: "Der Anfang", stop: "max_tokens" }]);
    expect(run.events[run.events.length - 1]).toEqual({
      type: "done",
      note: "cut",
    });
    expect(textOf(last(run.history))).toBe(`Der Anfang\n\n${NOTES.cut}`);
    const empty = await answer([{ stop: "max_tokens" }]);
    expect(empty.end).toBe("too_long");
    expectValid(empty.history);
  });

  it("cut off in the middle of a call: nothing runs", async () => {
    const run = await answer([
      {
        text: "Moment.",
        calls: [{ name: "nachrichten_lesen", input: { days: 1 } }],
        stop: "max_tokens",
      },
    ]);
    expect(run.context.seen).toEqual([]);
    expect(JSON.stringify(run.history)).not.toContain("tool_use");
  });

  it("refused: the text is taken back", async () => {
    const run = await answer([{ text: "Also", stop: "refusal" }]);
    expect(run.end).toBe("refused");
    expect(run.shown).toBe("");
    expect(run.events[run.events.length - 1]).toEqual({
      type: "error",
      code: "refused",
      retry: false,
    });
    expect(textOf(last(run.history))).toBe(NOTES.refused);
    expect(run.calls[0].ok).toBe(false);
  });

  it("full: a new conversation is needed", async () => {
    const run = await answer([
      { text: "Bis hier", stop: "model_context_window_exceeded" },
    ]);
    expect(run.end).toBe("chat_full");
    expectValid(run.history);
  });

  it("schema_enforcement_failed: once more, then an error", async () => {
    const once = await answer([
      { text: "x", stop: "schema_enforcement_failed" },
      { text: "Jetzt." },
    ]);
    expect(once.end).toBe("done");
    expect(once.shown).toBe("Jetzt.");
    const twice = await answer([
      { stop: "schema_enforcement_failed" },
      { stop: "schema_enforcement_failed" },
    ]);
    expect(twice.end).toBe("no_answer");
    expect(twice.requests).toHaveLength(2);
  });

  it.each(["pause_turn", "server_timeout", "compaction", "something_new"])(
    "%s: an error the person can repeat",
    async (stop) => {
      const run = await answer([{ text: "Hm", stop }]);
      expect(run.end).toBe("no_answer");
      expect(run.shown).toBe("");
      expect(run.steps).toEqual([]);
      const again = await answer([{ text: "Ja." }], { messages: run.history });
      expect(again.end).toBe("done");
    }
  );

  it("without a word: an error, and the next question still works", async () => {
    const run = await answer([{}]);
    expect(run.end).toBe("no_answer");
    const next = ask("Hallo?", run.history);
    expectValid(next);
    expect(next.map(({ role }) => role)).toEqual([
      ...["user", "system", "assistant", "user", "system"],
    ]);
  });

  it.each([
    [529, "overloaded_error", "", "no_answer", true],
    [401, "authentication_error", "", "not_available", false],
    [
      400,
      "invalid_request_error",
      "credit balance is too low",
      "no_credit",
      false,
    ],
  ])("HTTP %s", async (status, type, message, code, retry) => {
    const run = await answer([{ error: { status, type, message } }]);
    expect(run.events).toEqual([{ type: "error", code, retry }]);
    expect(run.calls[0]).toMatchObject({ ok: false, cost: 0 });
  });

  it("without a key", async () => {
    const run = await answer([], { deps: { client: null } });
    expect(run.end).toBe("not_available");
  });
});

describe("„Anhalten“", () => {
  it("while Claude writes: the text stays, the history is valid", async () => {
    const person = new AbortController();
    const run = await answer([{ text: "Ein langer Text", hangs: true }], {
      signal: person.signal,
      emit: (event) => {
        if (event.type === "text" && event.text.indexOf("t") >= 0) {
          setTimeout(() => person.abort(), 5);
        }
      },
    });
    expect(run.end).toBe("done");
    expect(textOf(last(run.history))).toBe(
      `Ein langer Text\n\n${NOTES.stopped}`
    );
    expectValid(ask("Weiter", run.history));
    // What was read is paid for.
    expect(run.calls[0]).toMatchObject({ inputTokens: 100, ok: true });
  });

  it("while a tool runs: nobody waits for it", async () => {
    const person = new AbortController();
    const run = await answer(
      [{ calls: [{ name: "nachrichten_lesen", input: { days: 1 } }] }],
      {
        signal: person.signal,
        context: {
          seen: [],
          slow: () => {
            person.abort();
            return new Promise(() => {});
          },
        },
      }
    );
    expect(run.end).toBe("done");
    expect(run.requests).toHaveLength(1);
    expectValid(run.history);
    expect(resultsOf(run.steps[0].messages[1])[0].is_error).toBe(true);
    expect(textOf(last(run.history))).toBe(NOTES.stopped);
  });
});

describe("60 seconds", () => {
  /** A clock that jumps while a tool runs. */
  const clock = () => {
    let time = 0;
    return { now: () => time, pass: (ms: number) => void (time += ms) };
  };
  const round = { name: "nachrichten_lesen", input: { days: 1 } };

  it("after 40 the browser calls again, and nothing is lost", async () => {
    const time = clock();
    const first = await answer([{ text: "Ich schaue.", calls: [round] }], {
      context: { seen: [], slow: async () => time.pass(41_000) },
      deps: { now: time.now },
    });
    expect(first.end).toBe("continue");
    expect(first.requests).toHaveLength(1);
    expect(first.events[first.events.length - 1]).toEqual({
      type: "continue",
    });

    const second = await answer([{ text: "Eine Nachricht." }], {
      messages: first.history,
    });
    expect(second.end).toBe("done");
    expect(first.shown + second.shown).toBe("Ich schaue.\n\nEine Nachricht.");
    // Still the same question.
    expect(second.calls[0].followUp).toBe(true);
  });

  it("the website answers with what it knows", async () => {
    const time = clock();
    const claude = fakeClaude([{ calls: [round] }, { text: "So viel." }]);
    const events: AssistantEvent[] = [];
    const end = await runAssistant<Context>({
      assistant: ASSISTANT,
      context: { seen: [], slow: async () => time.pass(41_000) },
      messages: ask("Was?"),
      emit: (event) => void events.push(event),
      whenTimeIsUp: "answer",
      deps: {
        client: claude.client,
        meter: { record: async () => {} },
        now: time.now,
      },
    });
    expect(end).toBe("done");
    expect(claude.requests[1].tool_choice).toEqual({ type: "none" });
  });

  it("a round that takes too long starts again in the next call", async () => {
    vi.useFakeTimers();
    const running = answer([
      { text: "Ich schaue.", calls: [round] },
      { text: "Halb fer", hangs: true },
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    const run = await running;
    expect(run.end).toBe("continue");
    expect(run.shown).toBe("Ich schaue.");
    expectValid(run.history);

    // Alone in a call it keeps what is there.
    const alone = answer([{ text: "Halb fer", hangs: true }], {
      messages: run.history,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    const cut = await alone;
    expect(cut.end).toBe("done");
    expect(cut.shown).toBe("\n\nHalb fer");
    expect(textOf(last(cut.history))).toContain(NOTES.cut);
  });

  it("at most twelve rounds per question, the last without tools", async () => {
    const answers = [
      ...Array.from({ length: 11 }, () => ({ calls: [round] })),
      { text: "Mehr weiß ich nicht." },
    ];
    const run = await answer(answers);
    expect(run.end).toBe("done");
    expect(run.requests).toHaveLength(12);
    expect(run.requests[10].tool_choice).toEqual({ type: "auto" });
    expect(run.requests[11].tool_choice).toEqual({ type: "none" });

    // Rounds of an earlier call count too.
    const half = await answer(answers.slice(11), {
      messages: run.history.slice(0, -1),
    });
    expect(half.requests[0].tool_choice).toEqual({ type: "none" });
  });
});
