/** Tells the receivers (eventReceivers.ts) that something happened. Server only. */
import { noteFailure } from "../closing/noteFailure";
import { currentCompanyId } from "./companyContext";
import type {
  EventData,
  EventName,
  EventSubject,
  PlatformEvent,
} from "./eventNames";
import { EVENT_RECEIVERS } from "./eventReceivers";
import { isFeatureOn } from "./featureStore";
import { timeLimit } from "./timeLimit";
import { isDuringImport } from "./viaImport";
import { areMailsOff } from "./withoutMails";

/** Nobody waits longer than that for all receivers together. */
const MAX_WAIT_MS = 10_000;

/**
 * Call it once it is saved, never inside a transaction. Never throws: a
 * receiver that fails changes nothing for the person, and nothing for the
 * other receivers.
 */
export async function emitEvent<N extends EventName>(
  name: N,
  data: EventSubject & EventData[N]
): Promise<void> {
  const viaImport = isDuringImport();
  // In the sample project nothing sets off anything else.
  if (areMailsOff() && !viaImport) return;
  const receivers = EVENT_RECEIVERS.filter(
    ({ events, alsoImported }) =>
      (events === "all" || events.includes(name)) &&
      (!viaImport || alsoImported)
  );
  if (!receivers.length) return;
  const within = timeLimit(MAX_WAIT_MS);
  await Promise.all(
    receivers.map(async ({ name: receiver, feature, receive }) => {
      try {
        if (feature && !(await isFeatureOn(feature))) return;
        const event = {
          ...data,
          ...(viaImport ? { viaImport } : {}),
          name,
          companyId: currentCompanyId(),
          at: new Date(),
        } as unknown as PlatformEvent;
        await within(() => receive(event));
      } catch (error) {
        console.error("EVENT_RECEIVER_FAILED", receiver, name, error);
        await noteFailure("event", error, data.submitId);
      }
    })
  );
}
