/**
 * Who wants to know what happens in the dashboard. Server only.
 *
 * A receiver is a file of its own in its area. Import what it does inside
 * `receive`, because this list is loaded with nearly every route:
 *
 *   {
 *     name: "automations",
 *     events: "all",
 *     feature: "automations",
 *     receive: async (event) =>
 *       (await import("../builder/runAutomations")).runAutomations(event),
 *   }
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
   * Runs in the company it happened in, after it was saved. May be called
   * twice for the same event if a background task is repeated.
   */
  receive(event: PlatformEvent): Promise<unknown>;
}

export const EVENT_RECEIVERS: readonly EventReceiver[] = [];
