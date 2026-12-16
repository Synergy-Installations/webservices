export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export interface TimeWindow {
  /** First millisecond that belongs to the window. */
  start: number;
  /** First millisecond that no longer belongs to it. */
  end: number;
}

/** The fixed window (full UTC hour, UTC day …) that `now` falls into. */
export function windowAt(now: number, lengthMs: number): TimeWindow {
  const start = Math.floor(now / lengthMs) * lengthMs;
  return { start, end: start + lengthMs };
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the next window starts; 0 if the request is allowed. */
  retryAfterSeconds: number;
}

/** `count` includes the request that is being decided. */
export function decide(
  count: number,
  limit: number,
  window: TimeWindow,
  now: number
): RateLimitDecision {
  if (count <= limit) return { allowed: true, retryAfterSeconds: 0 };
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((window.end - now) / 1000)),
  };
}
