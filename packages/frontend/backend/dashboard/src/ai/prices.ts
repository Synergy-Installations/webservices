/**
 * What Claude costs, in one place. List prices in dollars per million tokens,
 * without tax. Pure, no database.
 *
 * Source: https://platform.claude.com/docs/en/about-claude/pricing
 * Read on 2026-12-31. If a model is added here or in ai/client.ts, look there.
 */
import type Anthropic from "@anthropic-ai/sdk";

interface ModelPrice {
  input: number;
  /** For five minutes, the only kind we use. */
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

const PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-6": { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  "claude-opus-5-5": { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  // May answer after a refusal (REFUSAL_FALLBACK).
  "claude-opus-5": { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 },
  "claude-opus-4-8": { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 },
};

/** An unknown model counts like the dearest one here: rather too much. */
const DEAREST = PRICES["claude-opus-4-8"];

/** "claude-opus-5-5-20260901" is "claude-opus-5-5". */
const priceOf = (model: string): ModelPrice =>
  PRICES[model.replace(/-\d{8}$/, "")] ?? DEAREST;

export interface AiTokens {
  /** Without what came from or went into the cache. */
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  /** In tenths of a cent (0,001 $), rounded up. */
  cost: number;
}

export const NO_TOKENS: AiTokens = {
  inputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  outputTokens: 0,
  cost: 0,
};

type Usage = Pick<Anthropic.Beta.BetaUsage, "input_tokens" | "output_tokens"> &
  Partial<
    Pick<
      Anthropic.Beta.BetaUsage,
      "cache_creation_input_tokens" | "cache_read_input_tokens"
    >
  >;

/**
 * Tokens and cost of one answer. If a second model stepped in, `iterations`
 * lists every try with its model, and each is paid at its own price.
 */
export function tokensOf(
  model: string,
  usage?: (Usage & Partial<Pick<Anthropic.Beta.BetaUsage, "iterations">>) | null
): AiTokens {
  if (!usage) return { ...NO_TOKENS };
  const tries = (usage.iterations ?? []).filter(
    (entry) => entry.type === "message" || entry.type === "fallback_message"
  );
  const parts: { model: string; usage: Usage }[] = tries.length
    ? tries.map((entry) => ({
        model: ("model" in entry && entry.model) || model,
        usage: entry,
      }))
    : [{ model, usage }];

  const total = { ...NO_TOKENS };
  let micros = 0;
  parts.forEach(({ model: own, usage: part }) => {
    const price = priceOf(own);
    const write = part.cache_creation_input_tokens ?? 0;
    const read = part.cache_read_input_tokens ?? 0;
    total.inputTokens += part.input_tokens;
    total.cacheWriteTokens += write;
    total.cacheReadTokens += read;
    total.outputTokens += part.output_tokens;
    // Dollars per million tokens are millionths of a dollar per token.
    micros +=
      part.input_tokens * price.input +
      write * price.cacheWrite +
      read * price.cacheRead +
      part.output_tokens * price.output;
  });
  // Rounded first, so that 0.1 + 0.2 does not become a tenth more.
  total.cost = Math.ceil(Math.round(micros) / 1000);
  return total;
}

/** Dollars of a setting in the unit of the counters. */
export const tenthsOfDollars = (dollars: number): number =>
  Math.round(dollars * 1000);

/** 1234 → „1,23 $“; what is less than a cent does not look like nothing. */
export const formatDollars = (tenths: number): string =>
  tenths > 0 && tenths < 10
    ? "unter 0,01 $"
    : `${(tenths / 1000).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} $`;
