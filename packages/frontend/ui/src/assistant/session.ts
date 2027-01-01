/**
 * The conversation in the browser: sends questions, reads the answer while it
 * is written, calls again when the time of a route is up, and carries out
 * cards. Without React, so that it can be tested; useAssistant.tsx connects
 * it to a component.
 */
import type {
  ChatView,
  StoredConversation,
} from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import {
  type AssistantEvent,
  type AssistantFailure,
  readEvents,
} from "@com.synergy/frontend-backend-dashboard/assistant/events";
import type {
  AssistantProposal,
  ProposalDecision,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import type {
  AssistantMessage,
  AssistantPart,
} from "@com.synergy/frontend-backend-dashboard/assistant/transcript";
import { executeProposal } from "./execute";

export type { AssistantMessage, AssistantPart, ChatView };

export interface AssistantQuestion {
  text: string;
  /** Names of added files, shown with the question. */
  files?: readonly { name: string }[];
  /** Whatever the route needs besides: open page, references of files. */
  data?: Record<string, unknown>;
}

export interface SendRequest {
  /** Null: go on with the last question. */
  question: AssistantQuestion | null;
  /** All that is shown; the last one is the question. */
  messages: readonly AssistantMessage[];
}

/** What the page says around a stored conversation. */
export type ChatInfo = Omit<StoredConversation, keyof ChatView>;

/** How the browser talks to the routes; see transports.ts. */
export interface AssistantTransport {
  send(request: SendRequest, signal: AbortSignal): Promise<Response>;
  /** Only if the server stores the conversation. */
  load?(): Promise<ChatView & Partial<ChatInfo>>;
  stop?(): Promise<void>;
  reset?(): Promise<void>;
  decide?(
    decision: ProposalDecision
  ): Promise<{ proposal: AssistantProposal } | { problem: string }>;
}

export interface AssistantSnapshot {
  messages: readonly AssistantMessage[];
  /** loading: the stored conversation is on its way. */
  phase: "loading" | "ready" | "running";
  /** What Claude is doing: „Liest Nachrichten …“ */
  status: string | null;
  failure: { code: AssistantFailure; canRetry: boolean } | null;
  /** Null until it is loaded, and where nothing is stored. */
  info: ChatInfo | null;
}

export interface SessionOptions {
  transport: AssistantTransport;
  /** After a card was carried out, to load the page's data again. */
  onExecuted?: (proposal: AssistantProposal, data?: unknown) => void;
  execute?: typeof executeProposal;
  /** How often to look for an answer that is being written elsewhere. */
  pollMs?: number;
}

export interface AssistantSession {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AssistantSnapshot;
  /** Loads the stored conversation; call it once at the beginning. */
  start(): Promise<void>;
  /** False if an answer is still being written: keep the text. */
  ask(question: AssistantQuestion): boolean;
  stop(): void;
  retry(): Promise<void>;
  reset(): Promise<void>;
  /** Another conversation is the running one now: loads that. */
  reload(): Promise<void>;
  /** Carries out a card, with changed lines by field and the second click. */
  run(
    id: string,
    values?: Record<string, string>,
    confirmed?: boolean
  ): Promise<void>;
  /** Several cards, one after the other. */
  runAll(
    cards: readonly { id: string; values?: Record<string, string> }[]
  ): Promise<void>;
  reject(id: string): Promise<void>;
  /** The component is gone; nothing is shown any more. */
  dispose(): void;
}

/** Twelve rounds never need more calls. */
const MAX_CALLS = 15;

const EMPTY: AssistantSnapshot = {
  messages: [],
  phase: "ready",
  status: null,
  failure: null,
  info: null,
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** What an answer that is no stream means. */
async function failureOf(response: Response): Promise<AssistantEvent> {
  if (response.status === 429) {
    return { type: "error", code: "limit_reached", retry: false };
  }
  return response.status >= 500 || response.ok
    ? { type: "error", code: "no_answer", retry: true }
    : { type: "error", code: "not_available", retry: false };
}

const questionsIn = (messages: readonly AssistantMessage[]): number =>
  messages.filter(({ role }) => role === "user").length;

export function createSession({
  transport,
  onExecuted,
  execute = executeProposal,
  pollMs = 2_000,
}: SessionOptions): AssistantSession {
  let snapshot: AssistantSnapshot = transport.load
    ? { ...EMPTY, phase: "loading" }
    : EMPTY;
  const listeners = new Set<() => void>();
  let current: AbortController | null = null;
  let lastQuestion: AssistantQuestion | null = null;
  /** The next question waits for „Anhalten“ and „Neues Gespräch“. */
  let stopping: Promise<void> = Promise.resolve();
  let number = 0;

  const set = (change: Partial<AssistantSnapshot>) => {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((listener) => listener());
  };
  const fail = (code: AssistantFailure, canRetry: boolean) =>
    set({ phase: "ready", status: null, failure: { code, canRetry } });

  /** Changes the answer at the end; starts one if there is none. */
  const changeAnswer = (
    change: (message: AssistantMessage) => AssistantMessage
  ) => {
    const { messages } = snapshot;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant") {
      set({ messages: [...messages.slice(0, -1), change(last)] });
      return;
    }
    number += 1;
    const empty: AssistantMessage = {
      id: `answer-${number}`,
      role: "assistant",
      parts: [],
    };
    set({ messages: [...messages, change(empty)] });
  };
  const addPart = (part: AssistantPart) =>
    changeAnswer((message) => ({
      ...message,
      parts: [...message.parts, part],
    }));
  const changeProposal = (
    id: string,
    change: (proposal: AssistantProposal) => AssistantProposal
  ) =>
    set({
      messages: snapshot.messages.map((message) => ({
        ...message,
        parts: message.parts.map((part) =>
          part.type === "proposal" && part.proposal.id === id
            ? { ...part, proposal: change(part.proposal) }
            : part
        ),
      })),
    });

  const apply = (event: AssistantEvent) => {
    switch (event.type) {
      case "text":
        set({ status: null });
        changeAnswer((message) => {
          const last = message.parts[message.parts.length - 1];
          return {
            ...message,
            parts:
              last?.type === "text"
                ? [
                    ...message.parts.slice(0, -1),
                    { type: "text", text: last.text + event.text },
                  ]
                : [
                    ...message.parts,
                    { type: "text", text: event.text.replace(/^\s+/, "") },
                  ],
          };
        });
        break;
      case "retract":
        changeAnswer((message) => {
          const last = message.parts[message.parts.length - 1];
          if (last?.type !== "text") return message;
          const text = last.text.slice(
            0,
            Math.max(last.text.length - event.chars, 0)
          );
          return {
            ...message,
            parts: [
              ...message.parts.slice(0, -1),
              ...(text ? [{ type: "text" as const, text }] : []),
            ],
          };
        });
        break;
      case "status":
        set({ status: event.text });
        break;
      case "proposal":
        addPart({ type: "proposal", proposal: event.proposal });
        break;
      case "card":
        addPart({ type: "card", card: event.card });
        break;
    }
  };

  /** Lets the server answer, as often as it takes. */
  async function answer(question: AssistantQuestion | null): Promise<void> {
    const own = new AbortController();
    current = own;
    const isOver = () => own.signal.aborted;
    set({ phase: "running", status: null, failure: null });
    const { messages } = snapshot;
    let next = question;

    for (let call = 0; call < MAX_CALLS; call += 1) {
      let end: AssistantEvent | null = null;
      try {
        await stopping;
        if (isOver()) return;
        const response = await transport.send(
          { question: next, messages },
          own.signal
        );
        const isStream =
          response.ok &&
          !!response.body &&
          (response.headers.get("content-type") ?? "").includes("event-stream");
        if (isStream) {
          await readEvents(response.body!, (event) => {
            if (isOver()) return;
            if (["continue", "done", "error"].includes(event.type)) end = event;
            else apply(event);
          });
        } else end = await failureOf(response);
      } catch {
        // Below: no end means the connection broke off.
      }
      if (isOver()) return;
      const result = end as AssistantEvent | null;
      if (result?.type === "continue") {
        next = null;
        continue;
      }
      current = null;
      if (result?.type === "done") {
        const { note } = result;
        if (note) changeAnswer((message) => ({ ...message, note }));
        set({ phase: "ready", status: null });
      } else if (result?.type === "error") fail(result.code, result.retry);
      else fail("network", true);
      return;
    }
    current = null;
    fail("no_answer", true);
  }

  /** Shows the stored conversation; waits for an answer written elsewhere. */
  async function load(): Promise<ChatView | null> {
    if (!transport.load) return null;
    const own = new AbortController();
    current = own;
    for (;;) {
      const view = await transport.load();
      if (own.signal.aborted) return null;
      set({
        messages: view.messages,
        phase: view.state === "running" ? "running" : "ready",
        failure: view.isFull
          ? { code: "chat_full", canRetry: false }
          : view.state === "open"
            ? { code: "no_answer", canRetry: true }
            : null,
        status: null,
        info:
          view.kept === undefined
            ? null
            : { kept: view.kept, officeReads: !!view.officeReads },
      });
      if (view.state !== "running") {
        current = null;
        return view;
      }
      await wait(pollMs);
      if (own.signal.aborted) return null;
    }
  }

  async function runCard(
    id: string,
    values?: Record<string, string>,
    confirmed = false
  ): Promise<void> {
    if (!transport.decide) return;
    const showProblem = (reason: string) =>
      changeProposal(id, (proposal) => ({ ...proposal, reason }));
    changeProposal(id, ({ reason: _, ...proposal }) => ({
      ...proposal,
      state: "running",
    }));
    let decided: Awaited<ReturnType<typeof transport.decide>>;
    try {
      decided = await transport.decide({
        id,
        to: "running",
        ...(values && Object.keys(values).length ? { values } : {}),
        ...(confirmed ? { confirmed } : {}),
      });
    } catch {
      decided = { problem: "Keine Verbindung. Es wurde nichts geändert." };
    }
    if ("problem" in decided) {
      // Nothing was called; the card is as open as before.
      changeProposal(id, (proposal) => ({ ...proposal, state: "open" }));
      showProblem(decided.problem);
      return;
    }
    const { proposal } = decided;
    changeProposal(id, () => proposal);
    // In the „Rundgang“: confirmed, but there is nothing to call.
    if (proposal.state === "practised") return;
    const result = await execute(proposal);
    const { reason: _, ...rest } = proposal;
    const final: AssistantProposal = result.ok
      ? { ...rest, state: "done" }
      : { ...rest, state: "failed", reason: result.reason };
    changeProposal(id, () => final);
    const decision: ProposalDecision = result.ok
      ? { id, to: "done" }
      : { id, to: "failed", reason: result.reason };
    const report = () => transport.decide!(decision);
    // Claude should hear of it; the card itself is already right.
    await report().catch(() => report().catch(() => {}));
    if (result.ok) onExecuted?.(final, result.data);
    else if (result.isPartly) onExecuted?.(final);
  }

  async function start(): Promise<void> {
    if (!transport.load) return;
    try {
      await load();
    } catch {
      current = null;
      fail("network", true);
    }
  }

  /** What was on the screen and on its way is over. */
  const clear = (phase: AssistantSnapshot["phase"]) => {
    current?.abort();
    current = null;
    lastQuestion = null;
    set({ ...EMPTY, phase, info: snapshot.info });
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,

    start,

    ask(question) {
      const text = question.text.trim();
      if (snapshot.phase !== "ready" || !text) return false;
      number += 1;
      lastQuestion = { ...question, text };
      set({
        messages: [
          ...snapshot.messages,
          {
            id: `question-${number}`,
            role: "user",
            parts: [
              { type: "text", text },
              ...(question.files ?? []).map(({ name }) => ({
                type: "file" as const,
                name,
              })),
            ],
          },
        ],
      });
      void answer(lastQuestion);
      return true;
    },

    stop() {
      if (!current || snapshot.phase !== "running") return;
      current.abort();
      current = null;
      stopping = (transport.stop?.() ?? Promise.resolve()).catch(() => {});
      changeAnswer((message) => ({ ...message, note: "stopped" }));
      set({ phase: "ready", status: null });
    },

    async retry() {
      if (snapshot.phase !== "ready") return;
      set({ failure: null });
      if (!transport.load) {
        // The question stands there; half an answer to it goes.
        const { messages } = snapshot;
        const last = messages[messages.length - 1];
        if (last?.role === "assistant") {
          set({ messages: messages.slice(0, -1) });
        }
        await answer(lastQuestion);
        return;
      }
      const before = snapshot.messages;
      try {
        set({ phase: "loading" });
        const view = await load();
        if (!view) return;
        if (questionsIn(view.messages) < questionsIn(before) && lastQuestion) {
          // It never reached the server.
          set({ messages: before });
          await answer(lastQuestion);
        } else if (view.state === "open") await answer(null);
      } catch {
        current = null;
        set({ messages: before });
        fail("network", true);
      }
    },

    async reload() {
      clear("loading");
      await start();
    },

    async reset() {
      clear("ready");
      const reset = transport.reset?.() ?? Promise.resolve();
      // A question asked right away must not be deleted with the old ones.
      stopping = reset.catch(() => {});
      try {
        await reset;
      } catch {
        if (snapshot.phase === "ready") fail("network", true);
      }
    },

    run: runCard,

    async runAll(cards) {
      for (let index = 0; index < cards.length; index += 1) {
        const { id, values } = cards[index];
        await runCard(id, values);
      }
    },

    async reject(id) {
      if (!transport.decide) return;
      let problem: string | null = null;
      try {
        const decided = await transport.decide({ id, to: "rejected" });
        if ("problem" in decided) problem = decided.problem;
      } catch {
        problem = "Keine Verbindung. Bitte noch einmal versuchen.";
      }
      changeProposal(id, ({ reason: _, ...proposal }) =>
        problem
          ? { ...proposal, reason: problem }
          : { ...proposal, state: "rejected" }
      );
    },

    dispose() {
      current?.abort();
      current = null;
    },
  };
}
