/**
 * The same id each time for the same row of the same import: whatever runs
 * again finds what it made before. Server only.
 */
import { createHash } from "node:crypto";
import type { ImportTarget } from "./targets";

const hash = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

/** Begins with the time of the import, like every id of the database. */
export const makeIdFor =
  (runId: string) =>
  (table: string, row: number, target: ImportTarget): string =>
    `${runId.slice(0, 8)}${hash(`${runId}:${table}:${row}:${target}`).slice(0, 16)}`;

/** What was paid before the import; one for each invoice. */
export const paymentIdOf = (invoiceId: string): string =>
  `${invoiceId.slice(0, 8)}${hash(`${invoiceId}:payment`).slice(0, 16)}`;
