/**
 * When the dashboard repeats a failed request (RTK Query `retry`, see
 * api.ts). Before, every error was repeated up to six times with growing
 * pauses — also "no access" (403) and "not found" (404), which a repeat
 * cannot change, so a page showed such an error only after almost a minute.
 *
 * Repeated now: network errors, timeouts, server errors (5xx), 408 and 429.
 * A 401 only twice: right after a pause the login may still be renewing.
 * Endpoints can lower the number with `extraOptions: { maxRetries }`.
 */
export const DEFAULT_MAX_RETRIES = 6;
export const UNAUTHORIZED_RETRIES = 2;

/** `attempt` counts the failed tries so far (1 after the first). */
export function shouldRetryRequest(
  error: unknown,
  attempt: number,
  maxRetries: number
): boolean {
  if (attempt > maxRetries) return false;
  const status = httpStatusOf(error);
  if (status === null) return true;
  if (status === 401) return attempt <= UNAUTHORIZED_RETRIES;
  if (status === 408 || status === 429) return true;
  return status >= 500;
}

/** The endpoint's `extraOptions.maxRetries`, else DEFAULT_MAX_RETRIES. */
export function maxRetriesFrom(extraOptions: unknown): number {
  const value = (extraOptions as { maxRetries?: unknown } | null | undefined)
    ?.maxRetries;
  return typeof value === "number" && value >= 0 ? value : DEFAULT_MAX_RETRIES;
}

/**
 * HTTP status of an RTK Query error; also for answers that were no JSON
 * (PARSING_ERROR keeps it as `originalStatus`). Null for network errors.
 */
function httpStatusOf(error: unknown): number | null {
  const value = error as { status?: unknown; originalStatus?: unknown } | null;
  if (typeof value?.status === "number") return value.status;
  if (typeof value?.originalStatus === "number") return value.originalStatus;
  return null;
}
