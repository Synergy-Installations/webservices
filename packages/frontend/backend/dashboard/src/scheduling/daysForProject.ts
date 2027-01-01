/** Free days for the work of a project, to choose from. Server only. */
import type { ProjectOfServices } from "../services/serviceStore";
import { addDays } from "../orders/stepDue";
import { todayInVienna } from "../platform/inputs";
import { findAvailableStartDates } from "./availability";
import { getConfig } from "./config";
import { loadJobFields } from "./jobFields";
import { effortOf, effortOptions, projectWork } from "./projectWork";

/** The first free days, none before `from` days from now. */
export async function freeDaysFor(
  submit: ProjectOfServices,
  { count, from, now = new Date() }: { count: number; from: number; now?: Date }
): Promise<string[]> {
  const [{ kWp, components }, work, cfg] = await Promise.all([
    loadJobFields(submit),
    projectWork(submit),
    getConfig(),
  ]);
  const slots = await findAvailableStartDates({
    kWp,
    components,
    requirements: work.requirements.keys,
    preferredTeamId: null,
    movingSubmitId: String(submit._id),
    effort: effortOf(work, await effortOptions(work, cfg.surcharges)),
  });
  const first = addDays(todayInVienna(now), from);
  return slots
    .map(({ startDate }) => startDate)
    .filter((day) => day >= first)
    .slice(0, count);
}
