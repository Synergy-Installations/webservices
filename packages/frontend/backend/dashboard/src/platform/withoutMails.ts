/**
 * The sample project never writes to anybody. Everything that happens in it
 * runs in here, and `sendDashboardMail` sends nothing then. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";

// One per process: development loads modules again after a change.
const KEY = Symbol.for("synergie.withoutMails");
const holder = globalThis as unknown as Record<
  symbol,
  AsyncLocalStorage<true> | undefined
>;
const storage = (holder[KEY] ??= new AsyncLocalStorage<true>());

export const withoutMails = <T>(work: () => T): T => storage.run(true, work);

export const areMailsOff = (): boolean => storage.getStore() === true;
