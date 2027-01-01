import { describe, expect, it, vi } from "vitest";
import { asWritten } from "@com.synergy/frontend-backend-dashboard/language/translate";
import type { AssistantProposal } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { createSession } from "../../../assistant/session";
import { exerciseState } from "../ExerciseStrip";
import { goOn, progressText } from "../progress";
import { savedTransport } from "../savedTransport";
import { wasSaved } from "../useGoal";
import { NEW_TOUR } from "@com.synergy/frontend-backend-dashboard/tour/state";

const open = (answer: Parameters<typeof savedTransport>[0]["answer"]) => {
  const execute = vi.fn();
  const session = createSession({
    transport: savedTransport({ answer, t: asWritten, pauseMs: 0 }),
    execute,
  });
  const cards = (): AssistantProposal[] =>
    session
      .getSnapshot()
      .messages.flatMap(({ parts }) =>
        parts.flatMap((part) =>
          part.type === "proposal" ? [part.proposal] : []
        )
      );
  const ask = async () => {
    session.ask({ text: "Bitte" });
    await vi.waitFor(() => expect(session.getSnapshot().phase).toBe("ready"));
  };
  return { session, execute, cards, ask };
};

describe("a stored answer", () => {
  it("is asked, read and practised without calling anything", async () => {
    const { session, execute, cards, ask } = open("request");
    expect(exerciseState(session.getSnapshot(), 0)).toBe("asking");
    await ask();
    expect(session.getSnapshot().failure).toBeNull();
    expect(exerciseState(session.getSnapshot(), 0)).toBe("card");
    const [{ id, lines }] = cards();
    await session.run(id, { [lines[0].edit!.field]: "Foto vom Dach" });
    expect(cards()[0]).toMatchObject({
      state: "practised",
      lines: [{ value: "Foto vom Dach" }, {}, {}],
    });
    expect(execute).not.toHaveBeenCalled();
    expect(exerciseState(session.getSnapshot(), 0)).toBe("done");
  });

  it("is done as well when the card was refused", async () => {
    const { session, cards, ask } = open("task");
    await ask();
    await session.reject(cards()[0].id);
    expect(cards()[0].state).toBe("rejected");
    expect(exerciseState(session.getSnapshot(), 0)).toBe("done");
  });

  it("without a card it is done with the answer", async () => {
    const { session, ask } = open("limits");
    await ask();
    expect(exerciseState(session.getSnapshot(), 0)).toBe("done");
    // Two messages were there before: they do not count.
    expect(exerciseState(session.getSnapshot(), 2)).toBe("asking");
  });

  it("knows each of its cards, also after a second question", async () => {
    const { session, cards, ask } = open("task");
    await ask();
    await ask();
    expect(new Set(cards().map(({ id }) => id)).size).toBe(2);
    await session.run(cards()[1].id);
    expect(cards().map(({ state }) => state)).toContain("practised");
  });
});

describe("noticing what was done", () => {
  const entry = (over: object) => ({
    a: {
      status: "fulfilled",
      endpointName: "askFor",
      startedTimeStamp: 100,
      ...over,
    },
  });

  it("only what was saved since the step began", () => {
    expect(wasSaved(entry({}), ["askFor"], 50)).toBe(true);
    expect(wasSaved(entry({}), ["askFor"], 101)).toBe(false);
    expect(wasSaved(entry({ status: "rejected" }), ["askFor"], 50)).toBe(false);
    expect(wasSaved(entry({}), ["addMessage"], 50)).toBe(false);
    expect(wasSaved({ a: undefined }, ["askFor"], 0)).toBe(false);
  });
});

describe("the list of chapters", () => {
  it("offers to go on where there is something to go on with", () => {
    expect(goOn(NEW_TOUR)).toMatchObject({ do: "start" });
    expect(goOn({ ...NEW_TOUR, status: "paused" }).do).toBe("resume");
    expect(goOn({ ...NEW_TOUR, status: "skipped", done: ["one"] }).do).toBe(
      "resume"
    );
    expect(
      goOn({ ...NEW_TOUR, status: "finished", wasFinished: true }).label
    ).toBe("Von vorn beginnen");
  });

  it("counts only chapters there still are", () => {
    const tour = {
      chapters: [
        { key: "one", steps: [] },
        { key: "two", steps: [] },
      ],
      state: { ...NEW_TOUR, done: ["two", "gone"] },
    };
    expect(progressText(tour as never)).toBe("1 von 2 Kapiteln gesehen");
  });
});
