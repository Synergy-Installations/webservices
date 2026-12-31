import { useSyncExternalStore } from "react";
import { isInApp } from "./app";

const neverChanges = () => () => {};

/** Runs this page in the app? On the server and in a browser: no. */
export const useInApp = (): boolean =>
  useSyncExternalStore(neverChanges, isInApp, () => false);
