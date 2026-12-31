/**
 * A QR code as an SVG picture, for papers — pure and without a library. Only
 * what the papers need: bytes, correction level M, versions 1 to 13 (up to
 * 331 bytes; a transfer code allows no more).
 */

/** For each version from 1: codewords for correction in one block, blocks. */
const BLOCKS: readonly (readonly [correction: number, blocks: number])[] = [
  [10, 1],
  [16, 1],
  [26, 1],
  [18, 2],
  [24, 2],
  [16, 4],
  [18, 4],
  [22, 4],
  [22, 5],
  [26, 5],
  [30, 5],
  [22, 8],
  [22, 9],
];

const sizeOf = (version: number): number => version * 4 + 17;

/** Where the small squares sit, in both directions. */
function alignment(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const last = sizeOf(version) - 7;
  const step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  return [
    6,
    ...Array.from(
      { length: count - 1 },
      (_, index) => last - step * (count - 2 - index)
    ),
  ];
}

/** Codewords of a version, data and correction together. */
export function codewordsOf(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version > 1) {
    const count = Math.floor(version / 7) + 2;
    modules -= (25 * count - 10) * count - 55;
    if (version > 6) modules -= 36;
  }
  return Math.floor(modules / 8);
}

const dataCodewords = (version: number): number => {
  const [correction, blocks] = BLOCKS[version - 1];
  return codewordsOf(version) - correction * blocks;
};

/* ------------------------------------------------------------------ */
/* Correction (Reed-Solomon in the field of 256)                        */
/* ------------------------------------------------------------------ */

const multiply = (a: number, b: number): number => {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
};

function divisor(degree: number): number[] {
  const result = [...Array(degree - 1).fill(0), 1] as number[];
  let root = 1;
  for (let step = 0; step < degree; step++) {
    for (let index = 0; index < degree; index++) {
      result[index] = multiply(result[index], root);
      if (index + 1 < degree) result[index] ^= result[index + 1];
    }
    root = multiply(root, 2);
  }
  return result;
}

export function correctionOf(
  data: readonly number[],
  degree: number
): number[] {
  const by = divisor(degree);
  const result = Array(degree).fill(0) as number[];
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    by.forEach((value, index) => {
      result[index] ^= multiply(value, factor);
    });
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* From the text to the squares                                         */
/* ------------------------------------------------------------------ */

function codewords(bytes: Uint8Array, version: number): number[] {
  const capacity = dataCodewords(version);
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((byte) => push(byte, 8));
  push(0, Math.min(4, capacity * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let at = 0; at < bits.length; at += 8) {
    data.push(parseInt(bits.slice(at, at + 8).join(""), 2));
  }
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) {
    data.push(pad);
  }

  // Into blocks, and those one after the other, codeword by codeword.
  const [correction, count] = BLOCKS[version - 1];
  const short = Math.floor(capacity / count);
  const longOnes = capacity % count;
  let at = 0;
  const blocks = Array.from({ length: count }, (_, index) => {
    const length = short + (index >= count - longOnes ? 1 : 0);
    const part = data.slice(at, at + length);
    at += length;
    return { part, extra: correctionOf(part, correction) };
  });
  return [
    ...Array.from({ length: short + 1 }, (_, index) =>
      blocks.flatMap(({ part }) => (index < part.length ? [part[index]] : []))
    ).flat(),
    ...Array.from({ length: correction }, (_, index) =>
      blocks.map(({ extra }) => extra[index])
    ).flat(),
  ];
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

type Grid = (boolean | null)[][];

/** Everything that is not data; null: a place for data. */
function frame(version: number): Grid {
  const size = sizeOf(version);
  const grid: Grid = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null)
  );
  const set = (x: number, y: number, dark: boolean) => {
    if (x >= 0 && y >= 0 && x < size && y < size) grid[y][x] = dark;
  };
  for (let at = 0; at < size; at++) {
    set(6, at, at % 2 === 0);
    set(at, 6, at % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  const spots = alignment(version);
  const last = spots.length - 1;
  spots.forEach((cx, i) =>
    spots.forEach((cy, j) => {
      const isCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === last) ||
        (i === last && j === 0);
      if (isCorner) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    })
  );
  // Kept free for the format, filled in with the mask.
  writeFormat(grid, 0);
  if (version > 6) {
    let rest = version;
    for (let step = 0; step < 12; step++) {
      rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | rest;
    for (let index = 0; index < 18; index++) {
      const dark = ((bits >>> index) & 1) === 1;
      const a = size - 11 + (index % 3);
      const b = Math.floor(index / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  return grid;
}

/** Correction level M (0) and the mask, twice. */
function writeFormat(grid: Grid, mask: number): void {
  const size = grid.length;
  let rest = mask;
  for (let step = 0; step < 10; step++) {
    rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  }
  const bits = ((mask << 10) | rest) ^ 0x5412;
  const bit = (index: number) => ((bits >>> index) & 1) === 1;
  for (let index = 0; index <= 5; index++) grid[index][8] = bit(index);
  grid[7][8] = bit(6);
  grid[8][8] = bit(7);
  grid[8][7] = bit(8);
  for (let index = 9; index < 15; index++) grid[8][14 - index] = bit(index);
  for (let index = 0; index < 8; index++)
    grid[8][size - 1 - index] = bit(index);
  for (let index = 8; index < 15; index++)
    grid[size - 15 + index][8] = bit(index);
  grid[size - 8][8] = true;
}

/** The places for data in their order: up and down in pairs, from the right. */
export function dataPlaces(version: number): [x: number, y: number][] {
  const grid = frame(version);
  const size = grid.length;
  const places: [number, number][] = [];
  let isUp = true;
  for (let right = size - 1; right > 0; right -= 2) {
    // The column of the timing pattern is left out.
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const y = isUp ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (grid[y][x] === null) places.push([x, y]);
      }
    }
    isUp = !isUp;
  }
  return places;
}

/** How hard it is to read; the mask with the smallest number is taken. */
function penalty(grid: readonly (readonly boolean[])[]): number {
  const size = grid.length;
  let score = 0;
  const lines = [
    ...grid,
    ...Array.from({ length: size }, (_, x) => grid.map((row) => row[x])),
  ];
  for (const line of lines) {
    const text = line.map((dark) => (dark ? "1" : "0")).join("");
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    // Looks like one of the three big squares.
    for (let at = 0; at + 11 <= size; at++) {
      const part = text.slice(at, at + 11);
      if (part === "10111010000" || part === "00001011101") score += 40;
    }
  }
  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      const dark = grid[y][x];
      if (
        dark === grid[y][x + 1] &&
        dark === grid[y + 1][x] &&
        dark === grid[y + 1][x + 1]
      ) {
        score += 3;
      }
    }
  }
  const darkShare =
    grid.reduce((sum, row) => sum + row.filter(Boolean).length, 0) /
    (size * size);
  return score + Math.floor(Math.abs(darkShare * 100 - 50) / 5) * 10;
}

/** True: dark. Null: the text is too long. */
export function qrModules(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version =
    BLOCKS.findIndex(
      (_, index) =>
        12 + (index < 9 ? 0 : 8) + bytes.length * 8 <=
        dataCodewords(index + 1) * 8
    ) + 1;
  if (!version) return null;
  const words = codewords(bytes, version);
  const places = dataPlaces(version);
  const grids = MASKS.map((isTurned, mask) => {
    const grid = frame(version);
    writeFormat(grid, mask);
    places.forEach(([x, y], index) => {
      const dark =
        (((words[index >>> 3] ?? 0) >>> (7 - (index & 7))) & 1) === 1;
      grid[y][x] = dark !== isTurned(x, y);
    });
    return grid as boolean[][];
  });
  return grids.reduce((best, grid) =>
    penalty(grid) < penalty(best) ? grid : best
  );
}

/** With the white edge it needs; null: the text is too long. */
export function qrSvg(text: string): string | null {
  const modules = qrModules(text);
  if (!modules) return null;
  const edge = 4;
  const size = modules.length + edge * 2;
  const path = modules
    .flatMap((row, y) =>
      row.flatMap((dark, x) =>
        dark ? [`M${x + edge} ${y + edge}h1v1h-1z`] : []
      )
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>`;
}
