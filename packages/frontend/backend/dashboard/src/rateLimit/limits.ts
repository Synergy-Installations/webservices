/**
 * Limits for the routes that work without a login, and for those that write
 * to other people or ask other services. Adjust them here.
 *
 * `perSenderPerHour` counts one sender (see `senderFromHeaders`),
 * `allPerDay` counts all senders of a route together.
 */
export const RATE_LIMITS = {
  // The confirmation to the visitor. The mail to the office has its own,
  // higher limit, so that no real message is lost.
  "contact-form": { perSenderPerHour: 5, allPerDay: 100 },
  "contact-form-office": { perSenderPerHour: 20, allPerDay: 500 },
  "contact-funnel": { perSenderPerHour: 5, allPerDay: 100 },
  "contact-funnel-office": { perSenderPerHour: 20, allPerDay: 500 },
  // A questionnaire is stored first; its mails and appointment follow.
  "funnel-submit": { perSenderPerHour: 20, allPerDay: 500 },
  "funnel-user": { perSenderPerHour: 20, allPerDay: 500 },
  "pv-request": { perSenderPerHour: 5, allPerDay: 100 },
  "adviser-request": { perSenderPerHour: 5, allPerDay: 100 },
  "montage-booking": { perSenderPerHour: 5, allPerDay: 100 },
  "upload-url": { perSenderPerHour: 40, allPerDay: 1000 },
  "form-upload": { perSenderPerHour: 60, allPerDay: 1000 },
  "funnel-extract": { perSenderPerHour: 10, allPerDay: 100 },
  // Settings of a company: mails to people, looking up its domains.
  "company-invitation": { perSenderPerHour: 40, allPerDay: 200 },
  // Somebody sets up a company of their own.
  "company-sign-up": { perSenderPerHour: 10, allPerDay: 50 },
  "company-domain": { perSenderPerHour: 60, allPerDay: 300 },
} as const;

export type RateLimitedRoute = keyof typeof RATE_LIMITS;
