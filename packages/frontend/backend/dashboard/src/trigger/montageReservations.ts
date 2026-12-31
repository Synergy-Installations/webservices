import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every hour: reservations of Montagetermine that end soon or have ended. The
 * days are free by the clock, without this task; it sends the reminders and
 * the notices and tidies up.
 *
 * Requires MONGODB_URI and the SMTP settings of the dashboard (SMTP_USER,
 * SMTP_PASSWORD, …) in the Trigger.dev environment. Database modules are
 * imported lazily, as in montageCalendarSync.
 */
export const montageReservations = schedules.task({
  id: "montage-reservations",
  cron: "7 * * * *",
  maxDuration: 240,
  run: async () => {
    const { tendReservations } = await import("../calendar/reservations");
    const { forEachCompany } = await import("../platform/eachCompany");
    const runs = await forEachCompany("montage-reservations", () =>
      tendReservations()
    );
    logger.info("reservations", { runs });
    return runs;
  },
});
