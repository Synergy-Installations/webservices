import { describe, expect, it } from "vitest";
import { formatDollars, tenthsOfDollars, tokensOf } from "../prices";

const usage = {
  input_tokens: 1_000,
  cache_creation_input_tokens: 2_000,
  cache_read_input_tokens: 10_000,
  output_tokens: 500,
};

describe("tokensOf", () => {
  it("adds up what each kind of token costs", () => {
    // 0.004 + 0.010 + 0.002 + 0.010 = 0.026 $
    expect(tokensOf("claude-opus-5-6", usage)).toEqual({
      inputTokens: 1_000,
      cacheWriteTokens: 2_000,
      cacheReadTokens: 10_000,
      outputTokens: 500,
      cost: 26,
    });
    expect(tokensOf("claude-opus-5-6-20260915", usage).cost).toBe(26);
  });

  it("rounds up, so that small answers are not free", () => {
    const one = { input_tokens: 1, output_tokens: 1 };
    expect(tokensOf("claude-opus-5-6", one).cost).toBe(1);
    expect(tokensOf("claude-opus-5-6", null).cost).toBe(0);
  });

  it("counts an unknown model rather too dear", () => {
    expect(tokensOf("claude-unknown", usage).cost).toBeGreaterThan(26);
  });

  it("pays every try at the price of its model", () => {
    const entry = {
      input_tokens: 1_000,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation: null,
      output_tokens: 1_000,
    };
    expect(
      tokensOf("claude-opus-5", {
        ...usage,
        iterations: [
          { ...entry, type: "message", model: "claude-opus-5-6" },
          { ...entry, type: "fallback_message", model: "claude-opus-5" },
        ],
      })
      // 0.024 + 0.030 $
    ).toMatchObject({ inputTokens: 2_000, outputTokens: 2_000, cost: 54 });
  });
});

describe("dollars", () => {
  it("are written the way the office reads them", () => {
    expect(formatDollars(0)).toBe("0,00 $");
    expect(formatDollars(4)).toBe("unter 0,01 $");
    expect(formatDollars(1_234)).toBe("1,23 $");
    expect(tenthsOfDollars(20)).toBe(20_000);
  });
});
