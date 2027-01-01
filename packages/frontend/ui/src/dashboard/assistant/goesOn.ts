import { isUndecided } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import type { AssistantMessage } from "../../assistant/session";

/**
 * Nothing happens by itself after a card: that would cost without anybody
 * having asked. Is every card of the last answer decided, and one of them
 * done, then „Weiter“ may be offered. Pure.
 */
export function goesOn(messages: readonly AssistantMessage[]): boolean {
  const last = messages[messages.length - 1];
  if (last?.role !== "assistant") return false;
  const cards = last.parts.flatMap((part) =>
    part.type === "proposal" ? [part.proposal] : []
  );
  return (
    cards.some(({ state }) => state === "done") &&
    cards.every((card) => !isUndecided(card) && card.state !== "running")
  );
}
