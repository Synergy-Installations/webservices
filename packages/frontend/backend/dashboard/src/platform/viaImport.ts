/**
 * Whatever an import (dataImport/) creates or takes back runs in here. What
 * happens then is marked with `viaImport` and no receiver gets it, unless it
 * asks for it (eventReceivers.ts): a list of old projects is no news. No
 * mails and no notices either. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { withoutMails } from "./withoutMails";

// One per process: development loads modules again after a change.
const KEY = Symbol.for("synergie.viaImport");
const holder = globalThis as unknown as Record<
  symbol,
  AsyncLocalStorage<true> | undefined
>;
const storage = (holder[KEY] ??= new AsyncLocalStorage<true>());

export const duringImport = <T>(work: () => T): T =>
  storage.run(true, () => withoutMails(work));

export const isDuringImport = (): boolean => storage.getStore() === true;
