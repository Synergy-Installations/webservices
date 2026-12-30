/**
 * Limits for the routes that work without a login. Adjust them here.
 *
 * `perSenderPerHour` counts one sender (see `senderFromHeaders`),
 * `allPerDay` counts all senders of a route together.
 */
export const RATE_LIMITS = {
  "contact-form": { perSenderPerHour: 5, allPerDay: 100 },
  "contact-funnel": { perSenderPerHour: 5, allPerDay: 100 },
  "pv-request": { perSenderPerHour: 5, allPerDay: 100 },
  "montage-booking": { perSenderPerHour: 5, allPerDay: 100 },
  "upload-url": { perSenderPerHour: 40, allPerDay: 1000 },
  "funnel-extract": { perSenderPerHour: 10, allPerDay: 100 },
} as const;

export type RateLimitedRoute = keyof typeof RATE_LIMITS;
