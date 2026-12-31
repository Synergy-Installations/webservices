// @vitest-environment jsdom
// No JSX here: the tests take the tsconfig of the app, which leaves it as it is.
import { act, createElement as h, Fragment, StrictMode, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AssistantEvent,
  encodeEvent,
} from "@com.synergy/frontend-backend-dashboard/assistant/events";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { AssistantProposal } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { AssistantInput } from "@com.synergy/frontend-ui/assistant/AssistantInput";
import { AssistantMessages } from "@com.synergy/frontend-ui/assistant/AssistantMessages";
import { ENGLISH } from "@com.synergy/frontend-ui/assistant/look";
import {
  storedTransport,
  useAssistant,
  visitorTransport,
} from "@com.synergy/frontend-ui/assistant/useAssistant";

const ID = "0123456789abcdef01234567";
const card = (id: string): AssistantProposal => ({
  id,
  title: `Nachricht ${id}`,
  lines: [
    { label: "An", value: "Eva Muster" },
    {
      label: "Text",
      value: "Hallo",
      edit: { field: "message", type: "longText" },
    },
  ],
  action: proposalAction(
    "chatMessage",
    { submitId: ID, chatId: ID },
    { message: "Hallo" }
  ),
  state: "open",
});

const stream = (...events: AssistantEvent[]) =>
  new Response(events.map(encodeEvent).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
/** A stream that stays open until it is given up. */
const hanging = (signal: AbortSignal, ...events: AssistantEvent[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(events.map(encodeEvent).join(""))
        );
        signal.addEventListener("abort", () =>
          controller.error(new DOMException("x", "AbortError"))
        );
      },
    }),
    { headers: { "content-type": "text/event-stream" } }
  );

let root: Root;
let page: HTMLElement;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = vi.fn(() => ({ matches: false })) as any;
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const button = (name: string) =>
  Array.from(page.querySelectorAll("button")).find(
    (entry) =>
      entry.getAttribute("aria-label") === name || entry.textContent === name
  );
const press = async (name: string) => {
  const found = button(name);
  if (!found) throw new Error(`no button ${name}`);
  found.focus();
  await act(async () => found.click());
  await settle();
};
const type = (field: HTMLTextAreaElement | HTMLInputElement, value: string) =>
  act(async () => {
    const { set } = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field),
      "value"
    )!;
    set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (field: Element, init: KeyboardEventInit) =>
  act(async () => {
    field.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
    );
  });
const input = () => page.querySelector<HTMLTextAreaElement>("form textarea")!;
const status = () =>
  page.querySelector<HTMLElement>('p[role="status"]')!.textContent;

const Website = ({ send }: { send: typeof fetch }) => {
  const transport = useMemo(
    () => visitorTransport({ url: "/api/assistant", send }),
    [send]
  );
  const assistant = useAssistant({ transport });
  return h(
    Fragment,
    null,
    h(AssistantMessages, {
      assistant,
      texts: ENGLISH,
      classes: { question: "website-question" },
      startQuestions: ["What do you offer?"],
      renderCard: ({ kind }) => h("em", null, kind),
    }),
    h(AssistantInput, {
      texts: ENGLISH,
      isRunning: assistant.phase === "running",
      onAsk: (text) => assistant.ask({ text }),
      onStop: assistant.stop,
    })
  );
};

const Dashboard = ({
  send,
  onExecuted,
}: {
  send: typeof fetch;
  onExecuted?: () => void;
}) => {
  const transport = useMemo(
    () => storedTransport({ url: "/api/dashboard/assistant", send }),
    [send]
  );
  const assistant = useAssistant({ transport, onExecuted });
  return h(AssistantMessages, { assistant });
};

describe("on the website", () => {
  it("answers a suggested question, with safe text and cards", async () => {
    const send = vi.fn(async () =>
      stream(
        {
          type: "text",
          text: "**PV** and more: [Contact](/en/contact), [x](https://example.com) <img src=x>",
        },
        { type: "card", card: { kind: "phone", data: {} } },
        { type: "done" }
      )
    );
    await act(async () => root.render(h(Website, { send: send as any })));
    // Nothing is said before anything has happened.
    expect(status()).toBe("");
    await press("What do you offer?");
    expect(send).toHaveBeenCalledTimes(1);
    expect(page.querySelector("strong")?.textContent).toBe("PV");
    const links = Array.from(page.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/en/contact",
    ]);
    expect(page.querySelector("img")).toBeNull();
    expect(page.querySelector("em")?.textContent).toBe("phone");
    expect(page.querySelector(".website-question")?.textContent).toContain(
      "What do you offer?"
    );
    expect(status()).toContain("Answer: PV and more: Contact");
  });

  it("sends with Enter, not with Shift+Enter or within a word", async () => {
    const send = vi.fn(async (_url: unknown, init?: RequestInit) =>
      hanging(init!.signal!, { type: "text", text: "Well" })
    );
    await act(async () => root.render(h(Website, { send: send as any })));
    await type(input(), "Hello");
    await key(input(), { key: "Enter", shiftKey: true });
    await key(input(), { key: "Enter", isComposing: true });
    expect(send).not.toHaveBeenCalled();
    await key(input(), { key: "Enter" });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("");

    // While Claude writes, the next question waits in the field.
    await type(input(), "And");
    await key(input(), { key: "Enter" });
    expect(input().value).toBe("And");
    expect(button("Send")).toBeUndefined();
    await press("Stop");
    expect(page.textContent).toContain("Stopped");
    expect(button("Send")).toBeDefined();
  });

  it("offers „Noch einmal“ after an error", async () => {
    const answers = [
      () => Promise.reject(new TypeError("offline")),
      () =>
        Promise.resolve(
          stream({ type: "text", text: "Yes." }, { type: "done" })
        ),
    ];
    const send = vi.fn(() => answers.shift()!());
    await act(async () => root.render(h(Website, { send: send as any })));
    await press("What do you offer?");
    expect(page.textContent).toContain("The connection was interrupted.");
    await press("Try again");
    expect(page.textContent).toContain("Yes.");
    expect(page.textContent).not.toContain("interrupted");
  });

  it("stops Claude when the chat is closed", async () => {
    let signal: AbortSignal | undefined;
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      signal = init!.signal!;
      return hanging(signal, { type: "text", text: "Well" });
    });
    await act(async () =>
      root.render(h(StrictMode, null, h(Website, { send: send as any })))
    );
    await press("What do you offer?");
    expect(signal?.aborted).toBe(false);
    await act(async () => root.render(null));
    expect(signal?.aborted).toBe(true);
  });
});

describe("in the dashboard", () => {
  /** A server with two open cards; the calls of the cards arrive here too. */
  const server = () => {
    const log: string[] = [];
    const send = vi.fn(async (url: unknown, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (String(url).endsWith("/decision")) {
        log.push(`${body.id} ${body.to}`);
        const next = card(body.id);
        next.action.body = { message: body.values?.message ?? "Hallo" };
        return Response.json({
          success: true,
          data: { proposal: { ...next, state: body.to } },
        });
      }
      return Response.json({
        success: true,
        data: {
          state: "ready",
          isFull: false,
          messages: [
            {
              id: "m1",
              role: "assistant",
              parts: [
                { type: "proposal", proposal: card("v1") },
                { type: "proposal", proposal: card("v2") },
              ],
            },
          ],
        },
      });
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown, init?: RequestInit) => {
        log.push(`call ${JSON.parse(String(init?.body)).message}`);
        return Response.json({ success: true });
      })
    );
    return { send, log };
  };
  afterEach(() => vi.unstubAllGlobals());

  it("carries out a card with the changed text, focus stays there", async () => {
    const { send, log } = server();
    const onExecuted = vi.fn();
    await act(async () =>
      root.render(h(Dashboard, { send: send as any, onExecuted }))
    );
    await settle();
    expect(page.textContent).toContain("Eva Muster");
    const field = page.querySelector("textarea")!;
    expect(page.querySelector(`label[for="${field.id}"]`)?.textContent).toBe(
      "Text"
    );
    await type(field, "Liebe Eva");
    await press("Ausführen");
    expect(log).toEqual(["v1 running", "call Liebe Eva", "v1 done"]);
    expect(onExecuted).toHaveBeenCalledTimes(1);
    const [first] = Array.from(page.querySelectorAll("article"));
    expect(first.textContent).toContain("Ausgeführt");
    expect(document.activeElement).toBe(first);
  });

  it("carries out all at once, or discards one", async () => {
    const { send, log } = server();
    await act(async () => root.render(h(Dashboard, { send: send as any })));
    await settle();
    await press("Alle ausführen (2)");
    expect(log).toEqual([
      ...["v1 running", "call Hallo", "v1 done"],
      ...["v2 running", "call Hallo", "v2 done"],
    ]);
    expect(button("Alle ausführen (2)")).toBeUndefined();
  });

  it("discards without calling anything", async () => {
    const { send, log } = server();
    await act(async () => root.render(h(Dashboard, { send: send as any })));
    await settle();
    await press("Verwerfen");
    expect(log).toEqual(["v1 rejected"]);
    expect(page.textContent).toContain("Verworfen");
    // One is left: nothing to do at once.
    expect(page.textContent).not.toContain("Alle ausführen");
  });
});
