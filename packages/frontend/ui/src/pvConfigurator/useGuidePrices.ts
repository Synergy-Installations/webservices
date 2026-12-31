"use client";

import { useEffect, useState } from "react";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import type { PvGuidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";
import { usePvSetup } from "./setup";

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
  const { options, askPrices } = usePvSetup();
  // Drawing and place do not matter for the price, so they stay here. Only
  // a company can have a region.
  const request = JSON.stringify({
    ...plan,
    postalCode: options?.regions.length ? plan.postalCode : "",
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
        const result = await askPrices(
          JSON.parse(request) as PvPlan,
          controller.signal
        );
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
  }, [request, askPrices]);

  return { ...state, loading: state.request !== request };
}
