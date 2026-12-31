import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAutosave,
  type SaveProblem,
  type SaveState,
} from "../autosave";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const setUp = (answers: SaveProblem[] = []) => {
  const saved: string[] = [];
  const states: SaveState["at"][] = [];
  const autosave = createAutosave<string>(
    async (value) => {
      saved.push(value);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return answers.shift() ?? null;
    },
    ({ at }) => states.push(at),
    1000
  );
  return { autosave, saved, states };
};

describe("saving while somebody types", () => {
  it("waits for a pause and saves the last state once", async () => {
    const { autosave, saved, states } = setUp();
    autosave.change("a");
    await vi.advanceTimersByTimeAsync(500);
    autosave.change("ab");
    await vi.advanceTimersByTimeAsync(999);
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(saved).toEqual(["ab"]);
    expect(states.at(-1)).toBe("saved");
  });

  it("never saves twice at the same time", async () => {
    const { autosave, saved } = setUp();
    autosave.change("a");
    const first = autosave.flush();
    autosave.change("b");
    const second = autosave.flush();
    expect(saved).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(300);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(saved).toEqual(["a", "b"]);
  });

  it("keeps what could not be saved", async () => {
    const { autosave, saved, states } = setUp([
      { message: "Keine Verbindung.", isOver: false },
    ]);
    autosave.change("a");
    const first = autosave.flush();
    await vi.advanceTimersByTimeAsync(100);
    expect(await first).toBe(false);
    expect(states.at(-1)).toBe("failed");
    const again = autosave.flush();
    await vi.advanceTimersByTimeAsync(100);
    expect(await again).toBe(true);
    expect(saved).toEqual(["a", "a"]);
  });

  it("stops when somebody else saved", async () => {
    const { autosave, saved, states } = setUp([
      { message: "Jemand hat gespeichert.", isOver: true },
    ]);
    autosave.change("a");
    await vi.advanceTimersByTimeAsync(1100);
    autosave.change("b");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await autosave.flush()).toBe(false);
    expect(saved).toEqual(["a"]);
    expect(states.at(-1)).toBe("failed");
  });

  it("has nothing to do without a change", async () => {
    const { autosave, saved } = setUp();
    expect(await autosave.flush()).toBe(true);
    expect(saved).toEqual([]);
  });
});
