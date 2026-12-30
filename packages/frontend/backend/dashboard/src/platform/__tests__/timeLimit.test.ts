import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timeLimit, TimeLimitError } from "../timeLimit";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

describe("timeLimit", () => {
  it("gives the answer that comes in time, and the error of the work", async () => {
    const within = timeLimit(3000);
    const answer = within(() => after(1000, "da"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe("da");
    await expect(
      within(() => Promise.reject(new Error("kaputt")))
    ).rejects.toThrow("kaputt");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is one budget for all calls", async () => {
    const within = timeLimit(3000);
    const first = within(() => after(2000, 1));
    await vi.advanceTimersByTimeAsync(2000);
    await first;
    const second = within(() => after(2000, 2));
    const failed = expect(second).rejects.toThrow(TimeLimitError);
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    const work = vi.fn();
    await expect(within(work)).rejects.toThrow(TimeLimitError);
    expect(work).not.toHaveBeenCalled();
  });
});
