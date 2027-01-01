import { addListener, isFulfilled } from "@reduxjs/toolkit";
import type { MakeAppStore } from "../store/store";

/** Is this the news that one of these has just been saved? */
export const isSaved = (action: unknown, names: readonly string[]): boolean => {
  if (!isFulfilled(action)) return false;
  const arg = action.meta.arg as { type?: string; endpointName?: string };
  return arg?.type === "mutation" && names.includes(arg.endpointName ?? "");
};

/**
 * Calls back as soon as one of these is saved, until it is stopped. It is told
 * and does not look it up later: a form that closes after saving takes its
 * entry in the store along.
 */
export const onSaved = (
  { dispatch }: Pick<MakeAppStore, "dispatch">,
  names: readonly string[],
  then: () => void
): (() => void) => {
  const stop: unknown = dispatch(
    addListener({
      predicate: (action) => isSaved(action, names),
      effect: () => then(),
    })
  );
  // What the listener of the store answers; its type does not say so.
  return () => (stop as () => void)();
};
