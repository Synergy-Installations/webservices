/** The answer of a route that lets Claude talk. Server only. */
import { encodeEvent, type EmitEvent, PING } from "./events";

const PING_MS = 10_000;

/**
 * Runs `work` and streams what it emits. `signal` fires when the browser has
 * gone: the website assistant stops then, the one in the dashboard goes on,
 * since its answer is stored. An error in `work` becomes one polite event.
 */
export function eventStream(
  work: (emit: EmitEvent, signal: AbortSignal) => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const gone = new AbortController();
  let isOpen = true;
  let ping: ReturnType<typeof setInterval> | undefined;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        if (!isOpen) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          // Closed from the other side between two events.
          isOpen = false;
        }
      };
      const emit: EmitEvent = (event) => send(encodeEvent(event));
      ping = setInterval(() => send(PING), PING_MS);
      // Not returned: `start` would hold back the first events.
      void Promise.resolve()
        .then(() => work(emit, gone.signal))
        .catch((error: unknown) => {
          console.error("ASSISTANT_ROUTE_FAILED", error);
          emit({ type: "error", code: "no_answer", retry: true });
        })
        .then(() => {
          clearInterval(ping);
          if (!isOpen) return;
          isOpen = false;
          controller.close();
        });
    },
    cancel() {
      isOpen = false;
      clearInterval(ping);
      gone.abort();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      // Proxies must not collect the answer.
      "X-Accel-Buffering": "no",
    },
  });
}
