"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { AssistantProposal } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  type AssistantSession,
  type AssistantSnapshot,
  type AssistantTransport,
  createSession,
} from "./session";

export { storedTransport, visitorTransport } from "./transports";
export type {
  AssistantMessage,
  AssistantPart,
  AssistantQuestion,
  AssistantSnapshot,
  AssistantTransport,
} from "./session";

export type AssistantControls = AssistantSnapshot &
  Omit<AssistantSession, "subscribe" | "getSnapshot" | "start" | "dispose">;

const useBrowserLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * One conversation with the assistant. Give it the same `transport` as long
 * as the conversation is the same (useMemo); with another one it starts anew.
 * Closing the component stops an answer on the website; in the dashboard it
 * is finished and there when it is opened again.
 */
export function useAssistant({
  transport,
  onExecuted,
}: {
  transport: AssistantTransport;
  /**
   * After a card was carried out, to load the page's data again. `data` is
   * what the route answered.
   */
  onExecuted?: (proposal: AssistantProposal, data?: unknown) => void;
}): AssistantControls {
  const latest = useRef(onExecuted);
  useBrowserLayoutEffect(() => {
    latest.current = onExecuted;
  });
  const session = useMemo(
    () =>
      createSession({
        transport,
        onExecuted: (proposal, data) => latest.current?.(proposal, data),
      }),
    [transport]
  );
  useEffect(() => {
    void session.start();
    return () => session.dispose();
  }, [session]);

  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot
  );
  const { ask, stop, retry, reset, reload, run, runAll, reject } = session;
  return {
    ...snapshot,
    ask,
    stop,
    retry,
    reset,
    reload,
    run,
    runAll,
    reject,
  };
}

export default useAssistant;
