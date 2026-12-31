import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every 15 minutes: mirror the busy days of each Montageteam's external
 * calendar (secret iCal URL) as blocks in the Montagekalender.
 *
 * Requires MONGODB_URI in the Trigger.dev environment. Modules touching the
 * database are imported lazily so a missing env var can never break the
 * indexing of the other tasks in this worker.
 */
export const montageCalendarSync = schedules.task({
  id: "montage-external-calendar-sync",
  cron: "*/15 * * * *",
  maxDuration: 240,
  run: async () => {
    const { syncAllExternalCalendars } =
      await import("../scheduling/externalCalendar");
    const { forEachCompany } = await import("../platform/eachCompany");
    const runs = await forEachCompany("montage-external-calendar-sync", () =>
      syncAllExternalCalendars()
    );
    const results = runs.flatMap(({ result }) => result);
    for (const r of results) {
      if (r.ok) logger.info("synced", { teamId: r.teamId, ...r.result });
      else logger.warn("sync failed", { teamId: r.teamId, error: r.error });
    }
    return {
      teams: results.length,
      failed: results.filter((r) => !r.ok).length,
    };
  },
});
