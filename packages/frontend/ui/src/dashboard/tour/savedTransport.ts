/**
 * The assistant of the „Rundgang“ without Claude: the same conversation and
 * the same cards, but with a stored answer. Costs nothing and reaches
 * nothing: every card is only practised.
 */
import type { AssistantEvent } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import { encodeEvent } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import type { AssistantProposal } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  type SavedAnswerKey,
  savedEvents,
} from "@com.synergy/frontend-backend-dashboard/tour/answers";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { AssistantTransport } from "../../assistant/session";

/** As long as it takes to see that he is reading. */
const PAUSE_MS = 900;

export function savedTransport({
  answer,
  t,
  pauseMs = PAUSE_MS,
}: {
  answer: SavedAnswerKey;
  t: Translate;
  pauseMs?: number;
}): AssistantTransport {
  const cards = new Map<string, AssistantProposal>();
  let asked = 0;
  return {
    send: async (_request, signal) => {
      asked += 1;
      const events = savedEvents(answer, `v${asked}`, t);
      for (const event of events) {
        if (event.type === "proposal") {
          cards.set(event.proposal.id, event.proposal);
        }
      }
      const encoder = new TextEncoder();
      const write = (list: readonly AssistantEvent[]) =>
        encoder.encode(list.map(encodeEvent).join(""));
      return new Response(
        new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(write(events.slice(0, 1)));
            await new Promise((resolve) => setTimeout(resolve, pauseMs));
            if (!signal.aborted) controller.enqueue(write(events.slice(1)));
            controller.close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } }
      );
    },
    decide: async ({ id, to, values = {} }) => {
      const card = cards.get(id);
      if (!card) return { problem: "Diesen Vorschlag gibt es nicht mehr." };
      const decided: AssistantProposal = {
        ...card,
        lines: card.lines.map((line) => ({
          ...line,
          value: (line.edit && values[line.edit.field]) ?? line.value,
        })),
        state: to === "rejected" ? "rejected" : "practised",
      };
      cards.set(id, decided);
      return { proposal: decided };
    },
  };
}
