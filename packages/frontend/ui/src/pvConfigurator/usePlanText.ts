"use client";

import { useCallback } from "react";
import { parsePvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { usePvFormats, usePvTexts } from "./fields";

/** A saved plan as one line of text, for the e-mail of the questionnaire. */
export function usePlanText(): (saved: unknown) => string {
  const t = usePvTexts();
  const formats = usePvFormats();
  return useCallback(
    (saved) => {
      const plan = parsePvPlan(saved);
      if (!plan) return t("embedded.none");
      return planRows(plan, t as Translate, formats)
        .map(({ label, value }) => `${label}: ${value}`)
        .join("; ");
    },
    [t, formats]
  );
}
