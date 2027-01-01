import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AssistantEvent,
  encodeEvent,
} from "@com.synergy/frontend-backend-dashboard/assistant/events";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type {
  AssistantProposal,
  ProposalDecision,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { executeProposal } from "../execute";
import {
  type AssistantTransport,
  type ChatView,
  createSession,
  type SendRequest,
  type SessionOptions,
} from "../session";
import {
  storedTransport,
  visitorMessages,
  visitorTransport,
} from "../transports";

const ID = "0123456789abcdef01234567";
const STREAM = { headers: { "content-type": "text/event-stream" } };
const DONE: AssistantEvent = { type: "done" };
const text = (value: string): AssistantEvent => ({ type: "text", text: value });
const stream = (...events: AssistantEvent[]) =>
  new Response(events.map(encodeEvent).join(""), STREAM);

const card = (id: string, message = "Hallo"): AssistantProposal => ({
  id,
  title: "Nachricht schreiben",
  lines: [
    {
      label: "Text",
      value: message,
      edit: { field: "message", type: "longText" },
    },
  ],
  action: proposalAction(
    "chatMessage",
    { submitId: ID, chatId: ID },
    { message }
  ),
  state: "open",
});

/** A session whose server gives these answers, one per call. */
function open(
  answers: ((signal: AbortSignal) => Response | Promise<Response>)[],
  over: Partial<AssistantTransport> = {},
  options: Partial<SessionOptions> = {}
) {
  const sent: SendRequest[] = [];
  const queue = [...answers];
  const session = createSession({
    pollMs: 1,
    ...options,
    transport: {
      send: async (request, signal) => {
        sent.push(request);
        const next = queue.shift();
        if (!next) throw new Error("no answer left");
        return next(signal);
      },
      ...over,
    },
  });
  const ready = () =>
    vi.waitFor(() => expect(session.getSnapshot().phase).toBe("ready"));
  const shown = () =>
    session
      .getSnapshot()
      .messages.map(({ role, parts, note }) =>
        [
          role === "user" ? ">" : "<",
          ...parts.map((part) =>
            part.type === "text"
              ? part.text
              : part.type === "proposal"
                ? `[${part.proposal.id} ${part.proposal.state}]`
                : `[${part.type}]`
          ),
          ...(note ? [`(${note})`] : []),
        ].join(" ")
      );
  return { session, sent, ready, shown };
}

const view = (over: Partial<ChatView> = {}): ChatView => ({
  messages: [],
  state: "ready",
  isFull: false,
  ...over,
});
const message = (role: "user" | "assistant", value: string) => ({
  id: value,
  role,
  parts: [{ type: "text" as const, text: value }],
});

afterEach(() => vi.restoreAllMocks());

describe("a question", () => {
  it("shows the answer as it comes", async () => {
    const { session, sent, ready, shown } = open([
      () =>
        stream(
          { type: "status", text: "Liest Nachrichten …" },
          text("Eine "),
          text("Nachricht."),
          { type: "card", card: { kind: "link", data: {} } },
          text("\n\nMehr nicht."),
          DONE
        ),
    ]);
    const states: (string | null)[] = [];
    session.subscribe(() => states.push(session.getSnapshot().status));
    expect(session.ask({ text: "  Was ist neu? " })).toBe(true);
    // One at a time; the text stays in the field.
    expect(session.ask({ text: "Und?" })).toBe(false);
    await ready();
    expect(shown()).toEqual([
      "> Was ist neu?",
      "< Eine Nachricht. [card] Mehr nicht.",
    ]);
    expect(states).toContain("Liest Nachrichten …");
    expect(session.getSnapshot()).toMatchObject({
      status: null,
      failure: null,
    });
    expect(sent[0].question?.text).toBe("Was ist neu?");
    expect(session.ask({ text: "   " })).toBe(false);
  });

  it("goes on by itself when the time of the route is up", async () => {
    const { session, sent, ready, shown } = open([
      () => stream(text("Ich schaue."), { type: "continue" }),
      () => stream(text("\n\nGefunden."), DONE),
    ]);
    session.ask({ text: "Suche" });
    await ready();
    expect(shown()[1]).toBe("< Ich schaue.\n\nGefunden.");
    expect(sent.map(({ question }) => question?.text ?? null)).toEqual([
      "Suche",
      null,
    ]);
  });

  it("does not go on forever", async () => {
    const { session, sent, ready } = open(
      Array.from({ length: 40 }, () => () => stream({ type: "continue" }))
    );
    session.ask({ text: "Suche" });
    await ready();
    expect(sent.length).toBeLessThan(20);
    expect(session.getSnapshot().failure?.code).toBe("no_answer");
  });

  it("takes back what the server takes back", async () => {
    const { session, ready, shown } = open([
      () =>
        stream(text("Ja. Nein"), { type: "retract", chars: 5 }, text("!"), {
          type: "done",
          note: "cut",
        }),
    ]);
    session.ask({ text: "Ja?" });
    await ready();
    expect(shown()[1]).toBe("< Ja.! (cut)");
  });
});

describe("when something goes wrong", () => {
  it.each([
    [
      () => stream({ type: "error", code: "limit_reached", retry: false }),
      { code: "limit_reached", canRetry: false },
    ],
    // The function was ended from outside: no event says so.
    [() => stream(text("Halb")), { code: "network", canRetry: true }],
    [
      () => Promise.reject(new TypeError("offline")),
      { code: "network", canRetry: true },
    ],
    [
      () => new Response("Gateway", { status: 504 }),
      { code: "no_answer", canRetry: true },
    ],
    [
      () => new Response("{}", { status: 403 }),
      { code: "not_available", canRetry: false },
    ],
    [
      () => new Response("{}", { status: 429 }),
      { code: "limit_reached", canRetry: false },
    ],
    [
      () => new Response("<html>", { status: 200 }),
      { code: "no_answer", canRetry: true },
    ],
  ])("says so (%#)", async (answer, failure) => {
    const { session, ready } = open([answer]);
    session.ask({ text: "Hallo" });
    await ready();
    expect(session.getSnapshot().failure).toEqual(failure);
  });

  it("asks the same again on the website, without half an answer", async () => {
    const { session, sent, ready, shown } = open([
      () => stream(text("Halb")),
      () => stream(text("Ganz."), DONE),
    ]);
    session.ask({ text: "Hallo" });
    await ready();
    void session.retry();
    await vi.waitFor(() => expect(shown()).toEqual(["> Hallo", "< Ganz."]));
    expect(visitorMessages(sent[1].messages)).toEqual([
      { role: "user", text: "Hallo" },
    ]);
  });

  it("looks first what the server has in the dashboard", async () => {
    // The connection broke, but the answer was finished.
    const views = [
      view(),
      view({
        messages: [message("user", "Hallo"), message("assistant", "Ja.")],
      }),
    ];
    const { session, sent, ready, shown } = open([() => stream(text("J"))], {
      load: async () => views.shift()!,
    });
    await session.start();
    session.ask({ text: "Hallo" });
    await ready();
    expect(session.getSnapshot().failure?.code).toBe("network");
    await session.retry();
    expect(sent).toHaveLength(1);
    expect(shown()).toEqual(["> Hallo", "< Ja."]);
    expect(session.getSnapshot().failure).toBeNull();
  });

  it("waits for an answer that is still being written", async () => {
    const views = [
      view(),
      view({ messages: [message("user", "Hallo")], state: "running" }),
      view({
        messages: [message("user", "Hallo"), message("assistant", "Fertig.")],
      }),
    ];
    const { session, sent, ready, shown } = open([() => stream(text("F"))], {
      load: async () => views.shift()!,
    });
    await session.start();
    session.ask({ text: "Hallo" });
    await ready();
    await session.retry();
    expect(shown()).toEqual(["> Hallo", "< Fertig."]);
    expect(sent).toHaveLength(1);
  });

  it("goes on with a stored question, sends a lost one again", async () => {
    const views = [
      view(),
      // The first try never arrived.
      view(),
      view({ messages: [message("user", "Hallo")], state: "open" }),
    ];
    const { session, sent, ready } = open(
      [
        () => Promise.reject(new TypeError("offline")),
        () => stream({ type: "error", code: "no_answer", retry: true }),
        () => stream(text("Ja."), DONE),
      ],
      { load: async () => views.shift()! }
    );
    await session.start();
    session.ask({ text: "Hallo", data: { tab: "files" } });
    await ready();
    await session.retry();
    expect(sent[1].question).toMatchObject({
      text: "Hallo",
      data: { tab: "files" },
    });
    await session.retry();
    expect(sent[2].question).toBeNull();
    expect(session.getSnapshot().failure).toBeNull();
  });
});

describe("„Anhalten“", () => {
  it("ends at once; the next question waits for the server", async () => {
    let told: () => void = () => {};
    const stop = vi.fn(() => new Promise<void>((resolve) => (told = resolve)));
    const { session, sent, ready, shown } = open(
      [
        (signal) =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(
                  new TextEncoder().encode(encodeEvent(text("Es war")))
                );
                signal.addEventListener("abort", () =>
                  controller.error(new DOMException("x", "AbortError"))
                );
              },
            }),
            STREAM
          ),
        () => stream(text("Gern."), DONE),
      ],
      { stop }
    );
    session.ask({ text: "Erzähl" });
    await vi.waitFor(() => expect(shown()[1]).toBe("< Es war"));
    session.stop();
    expect(session.getSnapshot()).toMatchObject({
      phase: "ready",
      failure: null,
    });
    expect(shown()[1]).toBe("< Es war (stopped)");

    session.ask({ text: "Kürzer" });
    await Promise.resolve();
    expect(sent).toHaveLength(1);
    told();
    await ready();
    expect(shown()[3]).toBe("< Gern.");
  });

  it("a question after „Neues Gespräch“ waits until the old is deleted", async () => {
    let deleted: () => void = () => {};
    const { session, sent, ready, shown } = open(
      [() => stream(text("Alt."), DONE), () => stream(text("Neu."), DONE)],
      { reset: () => new Promise<void>((resolve) => (deleted = resolve)) }
    );
    session.ask({ text: "Eins" });
    await ready();
    void session.reset();
    expect(shown()).toEqual([]);
    session.ask({ text: "Zwei" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(sent).toHaveLength(1);
    deleted();
    await ready();
    expect(shown()).toEqual(["> Zwei", "< Neu."]);
  });

  it("shows another conversation once that is the running one", async () => {
    const info = { kept: "Wird behalten.", officeReads: true };
    const views = [
      view({ messages: [message("user", "Alt")] }),
      view({ messages: [message("user", "Früher")] }),
    ];
    const { session, ready, shown } = open([], {
      load: async () => ({ ...views.shift()!, ...info }),
      reset: async () => {},
    });
    await session.start();
    expect(shown()).toEqual(["> Alt"]);
    expect(session.getSnapshot().info).toEqual(info);
    void session.reload();
    expect(session.getSnapshot().phase).toBe("loading");
    await ready();
    expect(shown()).toEqual(["> Früher"]);
    // Empty again, and still with the notice above the field.
    await session.reset();
    expect(session.getSnapshot()).toMatchObject({ messages: [], info });
  });

  it("nothing is shown after the component is gone", async () => {
    const { session, shown } = open([() => stream(text("Zu spät"), DONE)]);
    session.ask({ text: "Hallo" });
    session.dispose();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(shown()).toEqual(["> Hallo"]);
  });
});

describe("cards", () => {
  async function withCards(
    ids: string[],
    { fails = "" }: { fails?: string } = {}
  ) {
    const log: string[] = [];
    const states: Record<string, AssistantProposal> = Object.fromEntries(
      ids.map((id) => [id, card(id)])
    );
    const decide = vi.fn(async ({ id, to, values }: ProposalDecision) => {
      log.push(`${id} ${to}`);
      if (to === "running" && states[id].state !== "open") {
        return { problem: "Das ist schon entschieden." };
      }
      states[id] = {
        ...card(id, values?.message ?? "Hallo"),
        state: to,
      };
      return { proposal: states[id] };
    });
    const execute = vi.fn<typeof executeProposal>(async ({ id, action }) => {
      log.push(`${id} calls ${action.body.message}`);
      return id === fails ? { ok: false, reason: "Belegt." } : { ok: true };
    });
    const onExecuted = vi.fn();
    const opened = open(
      [
        () =>
          stream(
            ...ids.map(
              (id): AssistantEvent => ({
                type: "proposal",
                proposal: card(id),
              })
            ),
            DONE
          ),
      ],
      { decide },
      { execute, onExecuted }
    );
    opened.session.ask({ text: "Mach" });
    await opened.ready();
    return { ...opened, log, decide, execute, onExecuted, states };
  }

  it("are stored as running before anything is called", async () => {
    const { session, log, shown, onExecuted } = await withCards(["v1"]);
    await session.run("v1", { message: "Liebe Eva" });
    expect(log).toEqual(["v1 running", "v1 calls Liebe Eva", "v1 done"]);
    expect(shown()[1]).toBe("< [v1 done]");
    expect(onExecuted).toHaveBeenCalledTimes(1);
  });

  it("are not carried out if another window was faster", async () => {
    const { session, execute, states } = await withCards(["v1"]);
    states.v1 = { ...states.v1, state: "done" };
    await session.run("v1");
    expect(execute).not.toHaveBeenCalled();
    expect(JSON.stringify(session.getSnapshot().messages)).toContain(
      "schon entschieden"
    );
  });

  it("run one after the other, an error stops only one", async () => {
    const { session, log, shown } = await withCards(["v1", "v2", "v3"], {
      fails: "v2",
    });
    await session.runAll([{ id: "v1" }, { id: "v2" }, { id: "v3" }]);
    expect(log.filter((entry) => entry.includes("calls"))).toHaveLength(3);
    expect(shown()[1]).toBe("< [v1 done] [v2 failed] [v3 done]");
  });

  it("pass on that the person has confirmed a second time", async () => {
    const { session, decide } = await withCards(["v1"]);
    await session.run("v1", undefined, true);
    expect(decide).toHaveBeenCalledWith({
      id: "v1",
      to: "running",
      confirmed: true,
    });
  });

  it("stay open and call nothing if the server wants to be asked again", async () => {
    const { session, decide, execute, shown } = await withCards(["v1"]);
    decide.mockResolvedValueOnce({ problem: "Bitte noch einmal bestätigen." });
    await session.run("v1");
    expect(execute).not.toHaveBeenCalled();
    expect(shown()[1]).toBe("< [v1 open]");
  });

  it("tell the page also if only a part of it went well", async () => {
    const { session, execute, onExecuted, shown } = await withCards(["v1"]);
    execute.mockResolvedValueOnce({
      ok: false,
      reason: "Die E-Mail ließ sich nicht senden.",
      isPartly: true,
    });
    await session.run("v1");
    expect(shown()[1]).toBe("< [v1 failed]");
    expect(onExecuted).toHaveBeenCalledTimes(1);
  });

  it("can be discarded without a call", async () => {
    const { session, execute, shown } = await withCards(["v1"]);
    await session.reject("v1");
    expect(shown()[1]).toBe("< [v1 rejected]");
    expect(execute).not.toHaveBeenCalled();
  });
});

describe("executeProposal", () => {
  const answer = (status: number, body: unknown) =>
    vi.fn(
      async (_url: unknown, _init?: RequestInit) =>
        new Response(JSON.stringify(body), { status })
    );

  it("calls exactly the route of the card", async () => {
    const send = answer(200, { success: true });
    expect(await executeProposal(card("v1"), send as typeof fetch)).toEqual({
      ok: true,
    });
    const [url, init] = send.mock.calls[0];
    expect(url).toBe(`/api/dashboard/submits/${ID}/chats/${ID}/messages`);
    expect(init).toMatchObject({
      method: "POST",
      body: '{"message":"Hallo"}',
      headers: { "X-Assistant-Proposal": "v1" },
    });
  });

  it("refuses what is not on the list", async () => {
    const send = answer(200, { success: true });
    const result = await executeProposal(
      {
        id: "v1",
        action: { method: "POST", path: "/api/dashboard/settings", body: {} },
      },
      send as typeof fetch
    );
    expect(result.ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [400, { success: false, error: "Bitte die Stunden eintragen." }, "Stunden"],
    [409, { success: false, error: "HOLD_EXPIRED" }, "inzwischen geändert"],
    [403, { success: false, error: "Forbidden" }, "fehlt Ihnen das Recht"],
    [500, "Oje", "nicht geklappt"],
    [200, { success: false }, "nicht geklappt"],
  ])("explains %s in plain words", async (status, body, reason) => {
    expect(
      await executeProposal(card("v1"), answer(status, body) as typeof fetch)
    ).toEqual({ ok: false, reason: expect.stringContaining(reason) });
  });
});

describe("a route that did only a part", () => {
  it.each([
    [{ problem: "Die E-Mail ließ sich nicht senden." }, "E-Mail"],
    [{ problems: ["Das PDF fehlt noch."] }, "PDF"],
    [{ mailSent: false, message: "Die Einladung ging nicht hinaus." }, "ging"],
  ])("is no success: %j", async (data, reason) => {
    const send = async () =>
      new Response(JSON.stringify({ success: true, data }));
    expect(await executeProposal(card("v1"), send as typeof fetch)).toEqual({
      ok: false,
      isPartly: true,
      reason: expect.stringContaining(reason),
    });
  });

  it("is one with a mail that went out", async () => {
    const data = { mailSent: true, message: "Die Einladung ist hinaus." };
    const send = async () =>
      new Response(JSON.stringify({ success: true, data }));
    expect(await executeProposal(card("v1"), send as typeof fetch)).toEqual({
      ok: true,
      data,
    });
  });
});

describe("transports", () => {
  it("the dashboard sends only the question, to its conversation", async () => {
    const send = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      Response.json({ success: true, data: view() })
    );
    const transport = storedTransport({
      url: "/api/dashboard/assistant",
      submitId: ID,
      send: send as typeof fetch,
    });
    await transport.send(
      {
        question: { text: "Hallo", data: { tab: "files" } },
        messages: [message("user", "alt")],
      },
      new AbortController().signal
    );
    const [url, init] = send.mock.calls[0];
    expect(url).toBe(`/api/dashboard/assistant?submitId=${ID}`);
    expect(JSON.parse(String(init?.body))).toEqual({
      question: { text: "Hallo", tab: "files" },
    });
    expect(await transport.load!()).toEqual(view());
    await transport.stop!();
    expect(send.mock.calls[2][0]).toBe(
      `/api/dashboard/assistant/stop?submitId=${ID}`
    );
  });

  it("the website sends the conversation, short enough", async () => {
    const send = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      stream(DONE)
    );
    const messages = Array.from({ length: 31 }, (_, index) =>
      message(index % 2 ? "assistant" : "user", `${index} ${"x".repeat(1_500)}`)
    );
    await visitorTransport({
      url: "/api/assistant",
      data: () => ({ page: "/at-AT" }),
      send: send as typeof fetch,
    }).send({ question: null, messages }, new AbortController().signal);
    const body = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(body.page).toBe("/at-AT");
    expect(body.messages.length).toBeLessThanOrEqual(20);
    expect(body.messages[0].role).toBe("user");
    expect(body.messages[body.messages.length - 1].text).toMatch(/^30 /);
    body.messages.forEach((entry: { text: string }) =>
      expect(entry.text.length).toBeLessThanOrEqual(1_000)
    );
  });
});
