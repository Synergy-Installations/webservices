"use client";

import { useGetStepTextsQuery } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import {
  CODE_STEP_TEXTS,
  stepTextsFrom,
} from "@com.synergy/frontend-backend-dashboard/templates/stepTexts";
import { useMemo } from "react";

/**
 * What the steps mean, in plain words, with the changes the office made on
 * /dashboard/vorlagen. Until they are loaded, the texts of the program.
 */
export function useStepTexts() {
  const { data } = useGetStepTextsQuery();
  return useMemo(() => {
    const entries = data?.data.entries ?? CODE_STEP_TEXTS;
    return { entries, textOf: stepTextsFrom(entries) };
  }, [data]);
}
