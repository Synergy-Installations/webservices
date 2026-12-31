/**
 * Limits for the routes that work without a login. Adjust them here.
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
  // The form in the chat. The chat itself has its limits on the settings page.
  "assistant-request": { perSenderPerHour: 5, allPerDay: 100 },
  "montage-booking": { perSenderPerHour: 5, allPerDay: 100 },
  "upload-url": { perSenderPerHour: 40, allPerDay: 1000 },
  "form-upload": { perSenderPerHour: 60, allPerDay: 1000 },
  // Signing in to the app, and an app that signs its phone off.
  "app-login": { perSenderPerHour: 30, allPerDay: 2000 },
  "app-device": { perSenderPerHour: 60, allPerDay: 2000 },
  "funnel-extract": { perSenderPerHour: 10, allPerDay: 100 },
} as const;

export type RateLimitedRoute = keyof typeof RATE_LIMITS;
