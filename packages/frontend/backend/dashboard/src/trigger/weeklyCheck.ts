import { logger, schedules } from "@trigger.dev/sdk/v3";

/** Where the links lead, unless DASHBOARD_ORIGIN says otherwise. */
const PUBLIC_ORIGIN = "https://synergie.cc";

/**
 * „Prüfliste“: once a week a mail with what was left lying. Runs every
 * morning and sends on the day of the settings page, so changing the day
 * needs no new release. Needs MONGODB_URI and the SMTP_* settings.
 */
export const weeklyCheck = schedules.task({
  id: "weekly-check",
  cron: { pattern: "45 6 * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { sendWeeklyCheck } = await import("../closing/weeklyCheckRun");
    const result = await sendWeeklyCheck({
      origin: process.env.DASHBOARD_ORIGIN?.trim() || PUBLIC_ORIGIN,
    });
    logger.info("Weekly check", { ...result });
    return result;
  },
});
