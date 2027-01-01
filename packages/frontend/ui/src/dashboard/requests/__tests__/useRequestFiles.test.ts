import { describe, expect, it } from "vitest";
import { type Sending, stillOnTheWay } from "../useRequestFiles";

const entry = (key: number, more: Partial<Sending> = {}): Sending => ({
  key,
  name: `foto-${key}.jpg`,
  file: new File(["x"], `foto-${key}.jpg`),
  percent: 0,
  problem: null,
  ...more,
});

describe("files on their way", () => {
  it("keep a stored one until the list has it", () => {
    const sending = [entry(1, { filePath: "/a/1.jpg" }), entry(2)];
    expect(stillOnTheWay(sending, [{ filePath: "/a/0.jpg" }])).toBe(sending);
    expect(stillOnTheWay(sending, [{ filePath: "/a/1.jpg" }])).toEqual([
      sending[1],
    ]);
  });

  it("keep what did not arrive", () => {
    const sending = [entry(1, { problem: "Nicht angekommen." })];
    expect(stillOnTheWay(sending, [{ filePath: "/a/1.jpg" }])).toBe(sending);
  });
});
