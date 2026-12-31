/**
 * What the server tells the browser while Claude answers, as server-sent
 * events. Pure, for both sides: writing on the server (stream.ts), reading in
 * the browser.
 */
import type { AssistantProposal } from "./proposals";

/**
 * - not_available: no key, or Claude refuses the request;
 * - no_answer: overloaded, too slow, out of reach;
 * - no_credit: the Anthropic account is empty;
 * - limit_reached: a limit of the settings page;
 * - refused: Claude does not answer this question;
 * - too_long: the answer did not fit;
 * - chat_full: the conversation has become too long;
 * - busy: an answer is already being written;
 * - network: the connection of the browser broke off.
 */
export type AssistantFailure =
  | "not_available"
  | "no_answer"
  | "no_credit"
  | "limit_reached"
  | "refused"
  | "too_long"
  | "chat_full"
  | "busy"
  | "network";

/**
 * Something other than text in an answer: a link card, a short form. `kind`
 * says which component shows it, `data` is checked by our tool.
 */
export interface AssistantCard {
  kind: string;
  data: Record<string, unknown>;
}

export type AssistantEvent =
  | { type: "text"; text: string }
  /** Takes back the last characters of the answer. */
  | { type: "retract"; chars: number }
  /** „Liest Nachrichten …“ */
  | { type: "status"; text: string }
  | { type: "proposal"; proposal: AssistantProposal }
  | { type: "card"; card: AssistantCard }
  /** Time is up, everything is stored: call again to go on. */
  | { type: "continue" }
  /** `stopped` by the person, `cut` because the answer was too long. */
  | { type: "done"; note?: "stopped" | "cut" }
  /** `retry`: the same question may work in a moment. */
  | { type: "error"; code: AssistantFailure; retry: boolean };

export type EmitEvent = (event: AssistantEvent) => void;

/** One event on the wire. */
export const encodeEvent = (event: AssistantEvent): string =>
  `data: ${JSON.stringify(event)}\n\n`;

/** Keeps the connection open while Claude thinks; readers skip it. */
export const PING = ": ping\n\n";

/**
 * Reads events from pieces of any size: a packet may end in the middle of an
 * event or hold several.
 */
export function eventParser(onEvent: EmitEvent): (chunk: string) => void {
  let rest = "";
  return (chunk) => {
    rest += chunk;
    const blocks = rest.split(/\r?\n\r?\n/);
    rest = blocks.pop() ?? "";
    blocks.forEach((block) => {
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.indexOf("data:") === 0)
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n");
      if (!data) return;
      let event: AssistantEvent;
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (event && typeof event.type === "string") onEvent(event);
    });
  };
}

/**
 * Reads an answer to its end. Rejects if the connection breaks; ends early
 * without an error if the server closes it.
 */
export async function readEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: EmitEvent
): Promise<void> {
  const reader = body.getReader();
  // `stream`: a letter like „ü“ may be split between two packets.
  const decoder = new TextDecoder();
  const push = eventParser(onEvent);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    push(decoder.decode(value, { stream: true }));
  }
  push(decoder.decode());
}
