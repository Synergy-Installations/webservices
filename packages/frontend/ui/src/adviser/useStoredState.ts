"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OpenGoals } from "@com.synergy/frontend-backend-dashboard/adviser/topics";
import { type AdviserState, NEW_STATE, parseState } from "./state";

/** Kept until the tab is closed, so that nothing is lost on a reload. */
const KEY = "energieberater";

export function forgetStoredState(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored then.
  }
}

/** The answers of the page; no personal data is among them. */
export function useStoredState(
  open: OpenGoals
): [AdviserState, (change: (state: AdviserState) => AdviserState) => void] {
  const [state, setState] = useState(NEW_STATE);
  // Two changes can come in the same moment, before the next render.
  const latest = useRef(state);

  // Only after the first render, which has to match the one of the server.
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
      latest.current = parseState(stored, open);
      setState(latest.current);
    } catch {
      // No storage (private mode) or something unreadable in it.
    }
    // The switches do not change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = useCallback(
    (update: (state: AdviserState) => AdviserState): void => {
      latest.current = update(latest.current);
      setState(latest.current);
      try {
        sessionStorage.setItem(KEY, JSON.stringify(latest.current));
      } catch {
        // It works without storage, too.
      }
    },
    []
  );

  return [state, change];
}
