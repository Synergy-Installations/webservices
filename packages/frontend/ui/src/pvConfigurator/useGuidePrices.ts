"use client";

import { useEffect, useState } from "react";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import type { PvGuidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";

/** Waits until a slider stands still. */
const DELAY_MS = 400;

export interface GuidePriceState {
  /** The last answer; while `loading` it belongs to the plan before. */
  result: PvGuidePrices | null;
  loading: boolean;
  failed: boolean;
}

/** Guide prices for the plan. Prices are calculated on the server only. */
export function useGuidePrices(plan: PvPlan): GuidePriceState {
  // Place and drawing do not matter for the price, so they stay here.
  const request = JSON.stringify({
    ...plan,
    postalCode: "",
    areas: plan.areas.map((area) => ({ ...area, polygon: [] })),
  });
  const [state, setState] = useState<GuidePriceState & { request: string }>({
    result: null,
    loading: true,
    failed: false,
    request: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/pv-konfigurator/richtwert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: request,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const result = (await response.json()) as PvGuidePrices;
        if (controller.signal.aborted) return;
        setState({ result, loading: false, failed: false, request });
      } catch {
        if (controller.signal.aborted) return;
        setState({ result: null, loading: false, failed: true, request });
      }
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request]);

  return { ...state, loading: state.request !== request };
}
