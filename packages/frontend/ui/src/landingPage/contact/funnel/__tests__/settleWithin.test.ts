import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleWithin } from "../settleWithin";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const never = () => new Promise<string>(() => undefined);

describe("settleWithin", () => {
  it("passes on an answer and an error", async () => {
    await expect(settleWithin(Promise.resolve("ok"), 100)).resolves.toBe("ok");
    await expect(
      settleWithin(Promise.reject(new Error("no")), 100)
    ).rejects.toThrow("no");
  });

  it("gives up when nothing comes", async () => {
    const result = settleWithin(never(), 100);
    const check = expect(result).rejects.toThrow("No answer in time");
    await vi.advanceTimersByTimeAsync(100);
    await check;
  });

  it("waits on while the visitor is busy", async () => {
    let busy = true;
    const settled = vi.fn();
    const result = settleWithin(never(), 100, () => busy).catch(settled);
    await vi.advanceTimersByTimeAsync(250);
    expect(settled).not.toHaveBeenCalled();
    busy = false;
    await vi.advanceTimersByTimeAsync(100);
    await result;
    expect(settled).toHaveBeenCalledOnce();
  });
});
