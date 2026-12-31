/**
 * What every way to Claude shares (askClaude and the assistants): the client,
 * the second model after a refusal and what an error means. Server only.
 */
import Anthropic from "@anthropic-ai/sdk";

/** Without the key there is no Claude; the callers say so in their words. */
export const clientFromEnv = (): Anthropic | null =>
  process.env.ANTHROPIC_API_KEY
    ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    : null;

/** If a safety filter stops a harmless request, another Claude model answers. */
export const REFUSAL_FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

/**
 * `not_available`: no key, or Claude refuses the key, the model or the request.
 * `no_answer`: overloaded, too slow or out of reach.
 * `no_credit`: the credit of the Anthropic account is used up.
 */
export type CallFailure = "not_available" | "no_answer" | "no_credit";

/** 4xx means our side is wrong (key, credit, request); those do not go away. */
export function callFailure(error: unknown): CallFailure {
  if (!(error instanceof Anthropic.APIError)) return "no_answer";
  if (typeof error.status !== "number") return "no_answer";
  if (
    error.status === 402 ||
    error.type === "billing_error" ||
    // Without credit, or above the limit set in the Anthropic account, the
    // answer is a plain 400 with only a sentence.
    /credit balance|usage limits/i.test(error.message)
  ) {
    return "no_credit";
  }
  return error.status < 500 && ![408, 409, 429].includes(error.status)
    ? "not_available"
    : "no_answer";
}
