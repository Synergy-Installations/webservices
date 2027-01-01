/**
 * Who wants to know what happens in the dashboard. Server only.
 *
 * A receiver is a file of its own in its area. Import what it does inside
 * `receive`, because this list is loaded with nearly every route.
 */
import type { EventName, PlatformEvent } from "./eventNames";
import type { FeatureKey } from "./features";

export interface EventReceiver {
  /** For the log. */
  name: string;
  events: readonly EventName[] | "all";
  /** Only in companies where this function is switched on. */
  feature?: FeatureKey;
  /**
   * Also gets what an import created (`viaImport`, platform/viaImport.ts).
   * Left out: rules, notices and mails are not for a list of old projects.
   */
  alsoImported?: boolean;
  /**
   * Runs in the company it happened in, after it was saved. May be called
   * twice for the same event if a background task is repeated.
   */
  receive(event: PlatformEvent): Promise<unknown>;
}

export const EVENT_RECEIVERS: readonly EventReceiver[] = [
  {
    name: "automations",
    events: "all",
    feature: "automations",
    receive: async (event) =>
      (await import("../builder/runAutomations")).runAutomations(event),
  },
  {
    name: "processes",
    events: "all",
    feature: "processes",
    receive: async (event) =>
      (await import("../processes/receive")).receiveProcesses(event),
  },
  {
    // Every new Anfrage belongs to a contact; without one it makes one.
    name: "contacts",
    events: ["submitCreated"],
    feature: "contacts",
    receive: async ({ submitId }) =>
      submitId &&
      (await import("../daily/contactStore")).linkSubmitById(submitId),
  },
  {
    // Messages and new people in a step are told where their mail goes out.
    name: "notices",
    events: [
      "submitCreated",
      "stepChanged",
      "fileAdded",
      "offerAccepted",
      "offerDeclined",
      "bookingCreated",
      "bookingMoved",
      "bookingCancelled",
      "invoiceReleased",
      "invoicePaid",
      "requestAnswered",
    ],
    feature: "notificationCenter",
    receive: async (event) =>
      (await import("../daily/noticeReceiver")).receiveNotice(event),
  },
  {
    // „Auf dem Laufenden bleiben“, for the customer alone.
    name: "customerNews",
    events: ["stepChanged", "requestAccepted"],
    feature: "customerProgress",
    receive: async (event) =>
      (await import("../portal/customerNews")).receiveCustomerNews(event),
  },
];
