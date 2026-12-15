"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EMPTY_PV_PLAN,
  parsePvPlan,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { missingIn, PV_STEPS, type PvStep } from "./steps";

/** Kept until the tab is closed, so that nothing is lost on a reload. */
const KEY = "pv-konfigurator";

export interface PlanState {
  plan: PvPlan;
  step: PvStep;
}

export const NEW_PLAN: PlanState = { plan: EMPTY_PV_PLAN, step: "building" };

export function readStoredPlan(): PlanState | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const plan = parsePvPlan(stored?.plan);
    if (!plan) return null;
    const step = PV_STEPS.find((name) => name === stored.step) ?? "building";
    const gap = PV_STEPS.slice(0, PV_STEPS.indexOf(step)).find(
      (name) => missingIn(name, plan) !== null
    );
    return { plan, step: gap ?? step };
  } catch {
    // No storage (private mode) or something unreadable in it.
    return null;
  }
}

function store(state: PlanState): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Planning works without storage, too.
  }
}

export function forgetStoredPlan(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored then.
  }
}

/** The plan of the page, with what was entered before a reload. */
export function useStoredPlan(): [
  PlanState,
  (changes: Partial<PlanState>) => void,
] {
  const [state, setState] = useState(NEW_PLAN);
  // Plan and step can change in the same moment, before the next render.
  const latest = useRef(state);

  // Only after the first render, which has to match the one of the server.
  useEffect(() => {
    const stored = readStoredPlan();
    if (!stored) return;
    latest.current = stored;
    setState(stored);
  }, []);

  const change = useCallback((changes: Partial<PlanState>): void => {
    latest.current = { ...latest.current, ...changes };
    setState(latest.current);
    store(latest.current);
  }, []);

  return [state, change];
}
