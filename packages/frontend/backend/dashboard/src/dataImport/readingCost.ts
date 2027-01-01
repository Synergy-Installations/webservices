/** What it costs to let Claude read a file, said before it starts. Pure. */
import { tokensOf } from "../ai/prices";
import type { ImportReading } from "./run";

/** A file with more than that is no list any more, or Claude goes in circles. */
export const MAX_ROUNDS = 40;

const TOKENS_A_PAGE = 3_000;
const TOKENS_A_ROUND = 4_000;
const QUESTION_TOKENS = 1_000;
/** About one answer. */
const TEXT_A_ROUND = 3_000;

/**
 * About, in tenths of a cent: a page has about fifteen entries, and from the
 * second question on the file is in the cache. Rather too much.
 */
export function readingCost({
  pages,
  type,
  bytes,
}: Pick<ImportReading, "pages" | "type" | "bytes">): number {
  const isText = type === "text";
  const input = Math.ceil(
    isText ? bytes / 3 : Math.max(1, pages) * TOKENS_A_PAGE
  );
  const rounds = Math.min(
    MAX_ROUNDS,
    Math.max(1, isText ? Math.ceil(bytes / TEXT_A_ROUND) : pages)
  );
  return tokensOf("claude-opus-5-5", {
    input_tokens: QUESTION_TOKENS * rounds,
    cache_creation_input_tokens: input,
    cache_read_input_tokens: input * (rounds - 1),
    output_tokens: TOKENS_A_ROUND * rounds,
  }).cost;
}
