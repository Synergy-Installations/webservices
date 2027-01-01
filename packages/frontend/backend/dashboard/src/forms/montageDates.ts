/** Free days for the question „Montagetermin“. Server only. */
import { isFeatureOn } from "../platform/featureStore";
import { findAvailableStartDates } from "../scheduling/availability";
import { getConfig } from "../scheduling/config";
import {
  effortOf,
  effortOptions,
  projectWork,
} from "../scheduling/projectWork";
import { extractSubmitFields } from "../scheduling/submitFields";
import { servicesForNewSubmit } from "../services/ofNewSubmit";
import { loadServices } from "../services/serviceStore";
import type { StoredAnswers } from "./submitData";

export interface FreeDate {
  startDate: string;
  endDate: string;
  workingDays: string[];
}

/** By the answers so far, the way the booking counts them afterwards. */
export async function freeDates(
  data: StoredAnswers,
  questionnaire?: { id: string }
): Promise<FreeDate[]> {
  if (!(await isFeatureOn("customerSelfBooking"))) return [];
  const { kWp, components } = extractSubmitFields({ data });
  const [cfg, services] = await Promise.all([getConfig(), loadServices()]);
  const work = await projectWork({
    _id: null,
    data,
    services: servicesForNewSubmit(
      { source: "questionnaire", data, questionnaire },
      services
    ),
  });
  const slots = await findAvailableStartDates({
    kWp,
    components,
    requirements: work.requirements.keys,
    preferredTeamId: null,
    effort: effortOf(work, await effortOptions(work, cfg.surcharges)),
  });
  // Who does the work is nobody's business here.
  return slots.map(({ startDate, endDate, workingDays }) => ({
    startDate,
    endDate,
    workingDays,
  }));
}
