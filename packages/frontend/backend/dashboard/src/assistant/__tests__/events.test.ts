import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AssistantEvent,
  encodeEvent,
  eventParser,
  PING,
  readEvents,
} from "../events";
import { eventStream } from "../stream";

const EVENTS: AssistantEvent[] = [
  { type: "status", text: "Liest Nachrichten …" },
  { type: "text", text: "Grüße\n\nan „alle“ 👋" },
  { type: "done" },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A body that delivers the bytes in pieces of this size. */
const inPieces = (text: string, size: number) => {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) {
        controller.enqueue(bytes.slice(at, at + size));
      }
      controller.close();
    },
  });
};

describe("reading events", () => {
  it.each([1, 2, 3, 7, 10_000])(
    "works in packets of %i bytes, also within a letter",
    async (size) => {
      const got: AssistantEvent[] = [];
      await readEvents(
        inPieces(PING + EVENTS.map(encodeEvent).join(PING), size),
        (event) => void got.push(event)
      );
      expect(got).toEqual(EVENTS);
    }
  );

  it("skips what it does not understand", () => {
    const got: AssistantEvent[] = [];
    const push = eventParser((event) => void got.push(event));
    push('event: x\ndata: {"type":"done"}\r\n\r\ndata: {kaputt\n\n');
    push("data: 5\n\ndata: null\n\n");
    push('data: {"type":"done"}');
    expect(got).toEqual([{ type: "done" }]);
  });
});

describe("eventStream", () => {
  it("sends what the work emits, then closes", async () => {
    const response = eventStream(async (emit) => {
      EVENTS.forEach(emit);
    });
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-transform");
    const got: AssistantEvent[] = [];
    await readEvents(response.body!, (event) => void got.push(event));
    expect(got).toEqual(EVENTS);
  });

  it("turns an error into a polite event", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = eventStream(async () => {
      throw new Error("mongodb://geheim");
    });
    const text = await response.text();
    expect(text).toContain('"code":"no_answer"');
    expect(text).not.toContain("geheim");
  });

  it("keeps the line open while Claude thinks", async () => {
    vi.useFakeTimers();
    const response = eventStream(
      () => new Promise((resolve) => setTimeout(resolve, 25_000))
    );
    const text = response.text();
    await vi.advanceTimersByTimeAsync(26_000);
    expect(await text).toBe(PING + PING);
  });

  it("tells the work when the browser has gone", async () => {
    let seen: AbortSignal | undefined;
    let send: (event: AssistantEvent) => void = () => {};
    const response = eventStream((emit, signal) => {
      seen = signal;
      send = emit;
      return new Promise(() => {});
    });
    await Promise.resolve();
    const reader = response.body!.getReader();
    send({ type: "text", text: "Hallo" });
    await reader.read();
    expect(seen?.aborted).toBe(false);
    await reader.cancel();
    expect(seen?.aborted).toBe(true);
    expect(() => send({ type: "text", text: "zu spät" })).not.toThrow();
  });
});
