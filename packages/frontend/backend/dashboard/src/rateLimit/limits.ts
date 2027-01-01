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
  // The form in the chat. The chat itself has its limits on the settings page.
  "assistant-request": { perSenderPerHour: 5, allPerDay: 100 },
  "montage-booking": { perSenderPerHour: 5, allPerDay: 100 },
  "upload-url": { perSenderPerHour: 40, allPerDay: 1000 },
  "form-upload": { perSenderPerHour: 60, allPerDay: 1000 },
  // Signing in to the app, and an app that signs its phone off.
  "app-login": { perSenderPerHour: 30, allPerDay: 2000 },
  "app-device": { perSenderPerHour: 60, allPerDay: 2000 },
  "funnel-extract": { perSenderPerHour: 10, allPerDay: 100 },
  // Own questionnaires, for all of a company together. How many Anfragen a day
  // one of them takes, the company sets itself (platform/features/forms.ts).
  "own-form-submit": { perSenderPerHour: 15, allPerDay: 5000 },
  "own-form-mail": { perSenderPerHour: 5, allPerDay: 500 },
  "own-form-upload": { perSenderPerHour: 60, allPerDay: 2000 },
  "own-form-look-up": { perSenderPerHour: 300, allPerDay: 10_000 },
  // One for every slider that stands still in the PV-Konfigurator.
  "own-form-price": { perSenderPerHour: 600, allPerDay: 20_000 },
  "own-form-count": { perSenderPerHour: 400, allPerDay: 20_000 },
  // Settings of a company: mails to people, looking up its domains.
  "company-invitation": { perSenderPerHour: 40, allPerDay: 200 },
  // Somebody sets up a company of their own.
  "company-sign-up": { perSenderPerHour: 10, allPerDay: 50 },
  "company-domain": { perSenderPerHour: 60, allPerDay: 300 },
  // Browsers report what the content policy does not allow.
  "content-policy": { perSenderPerHour: 30, allPerDay: 1000 },
  // Other programs that start an „Ablauf“, for all companies together.
  "process-hook": { perSenderPerHour: 600, allPerDay: 20_000 },
  // Questions to the operator, with a mail for each.
  "help-request": { perSenderPerHour: 20, allPerDay: 200 },
} as const;

/**
 * What costs computing time or money inside the dashboard. A route names it
 * in its wrapper, e.g. `companyRoute(handleGet, { costs: "search" })`; it is
 * counted per person and per company. High enough that nobody meets it at
 * work: it only stops a script or a page that asks in circles.
 */
export const COSTLY_LIMITS = {
  search: { perSenderPerHour: 1500, allPerDay: 30_000 },
  /** Numbers over all projects. */
  overview: { perSenderPerHour: 400, allPerDay: 5000 },
  pdf: { perSenderPerHour: 200, allPerDay: 2000 },
  /** Many files or documents at once. */
  export: { perSenderPerHour: 60, allPerDay: 500 },
  import: { perSenderPerHour: 100, allPerDay: 500 },
  /** Besides „Obergrenze für Claude“, which counts the month. */
  ai: { perSenderPerHour: 60, allPerDay: 500 },
  /** One for every photo. */
  upload: { perSenderPerHour: 1500, allPerDay: 15_000 },
  /** To customers and suppliers, and tests to oneself. */
  mail: { perSenderPerHour: 100, allPerDay: 1000 },
} as const;
export type CostlyWork = keyof typeof COSTLY_LIMITS;

export type RateLimitedRoute = keyof typeof RATE_LIMITS;
