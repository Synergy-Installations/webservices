import { describe, expect, it } from "vitest";
import type { AssistantMessage } from "../../../assistant/session";
import { goesOn } from "../goesOn";

const answer = (...states: string[]) =>
  ({
    role: "assistant",
    parts: [
      { type: "text", text: "Bitte sehr" },
      ...states.map((state, index) => ({
        type: "proposal",
        proposal: { id: `v${index}`, state },
      })),
    ],
  }) as unknown as AssistantMessage;
const question = {
  role: "user",
  parts: [{ type: "text", text: "Und jetzt?" }],
} as unknown as AssistantMessage;

describe("„Weiter“ after the cards", () => {
  it("is offered once all are decided and something was done", () => {
    expect(goesOn([question, answer("done")])).toBe(true);
    expect(goesOn([answer("done", "rejected")])).toBe(true);
  });

  it("is not there while a card waits, or when nothing came of it", () => {
    expect(goesOn([])).toBe(false);
    expect(goesOn([answer()])).toBe(false);
    expect(goesOn([answer("done", "open")])).toBe(false);
    expect(goesOn([answer("done", "running")])).toBe(false);
    expect(goesOn([answer("done", "failed")])).toBe(false);
    expect(goesOn([answer("rejected")])).toBe(false);
    expect(goesOn([answer("done"), question])).toBe(false);
  });
});
