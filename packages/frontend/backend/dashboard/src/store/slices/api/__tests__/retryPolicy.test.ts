import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_RETRIES,
  maxRetriesFrom,
  shouldRetryRequest,
} from "../retryPolicy";

describe("shouldRetryRequest", () => {
  it("does not repeat answers a repeat cannot change", () => {
    for (const status of [400, 403, 404, 409, 422]) {
      expect(shouldRetryRequest({ status }, 1, 6)).toBe(false);
    }
  });

  it("repeats server and network errors up to the limit", () => {
    expect(shouldRetryRequest({ status: 500 }, 1, 6)).toBe(true);
    expect(shouldRetryRequest({ status: 503 }, 6, 6)).toBe(true);
    expect(shouldRetryRequest({ status: 503 }, 7, 6)).toBe(false);
    expect(
      shouldRetryRequest({ status: "FETCH_ERROR", error: "x" }, 1, 6)
    ).toBe(true);
    expect(shouldRetryRequest({ status: "TIMEOUT_ERROR" }, 2, 6)).toBe(true);
  });

  it("repeats 408 and 429", () => {
    expect(shouldRetryRequest({ status: 408 }, 1, 6)).toBe(true);
    expect(shouldRetryRequest({ status: 429 }, 3, 6)).toBe(true);
  });

  it("repeats a 401 only twice (a login that is renewing)", () => {
    expect(shouldRetryRequest({ status: 401 }, 1, 6)).toBe(true);
    expect(shouldRetryRequest({ status: 401 }, 2, 6)).toBe(true);
    expect(shouldRetryRequest({ status: 401 }, 3, 6)).toBe(false);
  });

  it("reads the status of answers that were no JSON", () => {
    expect(
      shouldRetryRequest(
        { status: "PARSING_ERROR", originalStatus: 404, data: "", error: "" },
        1,
        6
      )
    ).toBe(false);
    expect(
      shouldRetryRequest(
        { status: "PARSING_ERROR", originalStatus: 502, data: "", error: "" },
        1,
        6
      )
    ).toBe(true);
  });

  it("never repeats with maxRetries 0", () => {
    expect(shouldRetryRequest({ status: 500 }, 1, 0)).toBe(false);
    expect(shouldRetryRequest({ status: 401 }, 1, 0)).toBe(false);
  });
});

describe("maxRetriesFrom", () => {
  it("takes the endpoint's number, else the default", () => {
    expect(maxRetriesFrom({ maxRetries: 0 })).toBe(0);
    expect(maxRetriesFrom({ maxRetries: 2 })).toBe(2);
    expect(maxRetriesFrom({})).toBe(DEFAULT_MAX_RETRIES);
    expect(maxRetriesFrom(undefined)).toBe(DEFAULT_MAX_RETRIES);
    expect(maxRetriesFrom({ maxRetries: -1 })).toBe(DEFAULT_MAX_RETRIES);
  });
});
