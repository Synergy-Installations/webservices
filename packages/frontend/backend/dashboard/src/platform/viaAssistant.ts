/**
 * Does this change come from a card of the assistant that somebody clicked?
 * The browser says so in a header, which anybody could send: it is a note in
 * the Änderungsprotokoll and decides nothing. Server only.
 */
import { AsyncLocalStorage } from "node:async_hooks";

// One per process: development loads modules again after a change.
const KEY = Symbol.for("synergie.viaAssistant");
const holder = globalThis as unknown as Record<
  symbol,
  AsyncLocalStorage<true> | undefined
>;
const storage = (holder[KEY] ??= new AsyncLocalStorage<true>());

/** `proposalId`: what stands in the header `PROPOSAL_HEADER`. */
export const viaAssistant = <T>(proposalId: string | null, work: () => T): T =>
  /^v\d{1,6}$/.test(proposalId ?? "") ? storage.run(true, work) : work();

export const isViaAssistant = (): boolean => storage.getStore() === true;
