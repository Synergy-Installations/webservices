/** Free days for the question „Montagetermin“. Server only. */
import { isFeatureOn } from "../platform/featureStore";
import { findAvailableStartDates } from "../scheduling/availability";
import { extractRequirements } from "../scheduling/capabilities";
import { getConfig } from "../scheduling/config";
import { durationOptions, durationParts } from "../scheduling/duration";
import {
  extractSubmitFields,
  extractWorkFacts,
} from "../scheduling/submitFields";
import type { StoredAnswers } from "./submitData";

export interface FreeDate {
  startDate: string;
  endDate: string;
  workingDays: string[];
}

/** By the answers so far, the way the booking counts them afterwards. */
export async function freeDates(data: StoredAnswers): Promise<FreeDate[]> {
  if (!(await isFeatureOn("customerSelfBooking"))) return [];
  const submit = { data };
  const { kWp, components } = extractSubmitFields(submit);
  const [cfg, byEffort] = await Promise.all([
    getConfig(),
    isFeatureOn("complexityDuration"),
  ]);
  const slots = await findAvailableStartDates({
    kWp,
    components,
    requirements: extractRequirements(data).keys,
    preferredTeamId: null,
    effort: byEffort
      ? {
          parts: durationParts(
            durationOptions(extractWorkFacts(submit), cfg.surcharges)
          ),
          fixedDays: null,
        }
      : null,
  });
  // Who does the work is nobody's business here.
  return slots.map(({ startDate, endDate, workingDays }) => ({
    startDate,
    endDate,
    workingDays,
  }));
}
