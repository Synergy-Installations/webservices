import { describe, expect, it } from "vitest";
import {
  codewordsOf,
  correctionOf,
  dataPlaces,
  qrModules,
  qrSvg,
} from "../qrCode";

const M_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9];
const M_CORRECTION = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22];

/** Reads a code back, as a phone would after finding it. */
function read(grid: boolean[][]): string {
  const version = (grid.length - 17) / 4;
  const formatBits = [
    ...Array.from({ length: 6 }, (_, y) => grid[y][8]),
    grid[7][8],
    grid[8][8],
    grid[8][7],
    ...Array.from({ length: 6 }, (_, index) => grid[8][5 - index]),
  ].reduce((sum, dark, index) => sum | (Number(dark) << index), 0);
  const format = (formatBits ^ 0x5412) >>> 10;
  expect(format >>> 3).toBe(0); // correction level M
  const mask = [
    (x: number, y: number) => (x + y) % 2,
    (_x: number, y: number) => y % 2,
    (x: number) => x % 3,
    (x: number, y: number) => (x + y) % 3,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3),
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2,
  ][format];
  const bits = dataPlaces(version).map(([x, y]) =>
    Number(grid[y][x] !== (mask(x, y) === 0))
  );
  const words = Array.from({ length: codewordsOf(version) }, (_, index) =>
    parseInt(bits.slice(index * 8, index * 8 + 8).join(""), 2)
  );
  const count = M_BLOCKS[version - 1];
  const correction = M_CORRECTION[version - 1];
  const total = words.length - count * correction;
  const short = Math.floor(total / count);
  const blocks = Array.from({ length: count }, (_, index) => ({
    data: [] as number[],
    length: short + (index >= count - (total % count) ? 1 : 0),
  }));
  let at = 0;
  for (let index = 0; index <= short; index++) {
    for (const block of blocks) {
      if (index < block.length) block.data.push(words[at++]);
    }
  }
  blocks.forEach(({ data }, index) => {
    const extra = Array.from(
      { length: correction },
      (_, step) => words[total + step * count + index]
    );
    expect(correctionOf(data, correction)).toEqual(extra);
  });
  const all = blocks
    .flatMap(({ data }) => data)
    .map((word) => word.toString(2).padStart(8, "0"))
    .join("");
  expect(all.slice(0, 4)).toBe("0100");
  const head = version < 10 ? 12 : 20;
  const length = parseInt(all.slice(4, head), 2);
  return new TextDecoder().decode(
    Uint8Array.from({ length }, (_, index) =>
      parseInt(all.slice(head + index * 8, head + 8 + index * 8), 2)
    )
  );
}

describe("QR code", () => {
  it("corrects like the example of the standard", () => {
    expect(
      correctionOf(
        [
          0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec,
          0x11, 0xec, 0x11, 0xec, 0x11,
        ],
        10
      )
    ).toEqual([0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
  });

  it("has as many codewords as the standard says", () => {
    expect([1, 2, 6, 7, 10, 13].map(codewordsOf)).toEqual([
      26, 44, 172, 196, 346, 532,
    ]);
  });

  it.each([1, 14, 15, 60, 107, 180, 213, 250, 331])(
    "can be read back with %i bytes",
    (length) => {
      const text = "Zahlung 2027-0012 ".repeat(20).slice(0, length);
      const grid = qrModules(text)!;
      expect(read(grid)).toBe(text);
    }
  );

  it("keeps umlauts", () => {
    expect(read(qrModules("Müller & Söhne")!)).toBe("Müller & Söhne");
  });

  it("says no to a text that is too long", () => {
    expect(qrModules("x".repeat(332))).toBeNull();
    expect(qrSvg("x".repeat(332))).toBeNull();
  });

  it("has a white edge", () => {
    expect(qrSvg("x")).toContain('viewBox="0 0 29 29"');
  });
});
