/**
 * What led to what: shared by „Regeln“ and „Abläufe“, so that neither sets
 * off the other without end. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { PlatformEvent } from "../platform/eventNames";

/**
 * The rules (by id) and processes („process:<id>“) that led to what happens
 * right now, the first one first. No further than RULE_LIMITS.chain.
 */
export const chain = new AsyncLocalStorage<readonly string[]>();

/** The same event twice is one occasion. */
export function occasionOf(event: PlatformEvent): string {
  const about = (() => {
    switch (event.name) {
      case "submitCreated":
        return event.submitId;
      case "projectClosed":
      case "stepChanged":
        // A project may be closed, or come to a step, more than once.
        return `${event.submitId}:${event.at.getTime()}`;
      case "taskDone":
        return `${event.taskId}:${event.at.getTime()}`;
      case "stepOverdue":
        return `${event.stepId}:${event.dueDate}`;
      case "messageCreated":
        return event.messageId;
      case "fileAdded":
        return event.assetId;
      case "offerSent":
      case "offerAccepted":
      case "offerDeclined":
        return event.offerId;
      case "bookingCreated":
      case "bookingMoved":
      case "bookingCancelled":
        return event.bookingId;
      case "invoiceReleased":
      case "invoicePaid":
        return event.invoiceId;
      case "requestCreated":
        return event.requestId;
      case "requestAnswered":
      case "requestAccepted":
      case "requestOverdue":
      case "requestsComplete":
        // Needed again, it can happen again.
        return `${event.requestId}:${event.at.getTime()}`;
    }
  })();
  return `${event.name}:${about}`;
}
