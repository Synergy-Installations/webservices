/** How much an import takes at once. Pure, for the page and the server. */

const MB = 1024 * 1024;

export const IMPORT_LIMITS = {
  /** One file, also a ZIP. */
  fileBytes: 25 * MB,
  files: 20,
  /** Of all files of one import together. */
  allBytes: 60 * MB,
  /** What a file may unpack to: a small one can be a huge one. */
  unpacked: 120 * MB,
  /** Of all tables together. */
  rows: 25_000,
  columns: 80,
  sheets: 20,
  /** Characters of one cell that are kept. */
  cell: 2_000,
  /** Text of a Word file that Claude reads. */
  text: 60_000,
  /** PDF or picture that Claude reads. */
  scanBytes: 7 * MB,
} as const;
