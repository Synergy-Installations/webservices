import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * „Prüfliste“: once a week a mail with what was left lying. Runs every
 * morning and sends on the day of the settings page, so changing the day
 * needs no new release. Each company has its own. Needs MONGODB_URI and the SMTP_* settings.
 */
export const weeklyCheck = schedules.task({
  id: "weekly-check",
  cron: { pattern: "45 6 * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { sendWeeklyCheck } = await import("../closing/weeklyCheckRun");
    const { backgroundOrigin } = await import("../platform/companyIdentity");
    const { forEachCompany } = await import("../platform/eachCompany");
    const runs = await forEachCompany("weekly-check", async () =>
      sendWeeklyCheck({ origin: await backgroundOrigin() })
    );
    logger.info("Weekly check", { runs });
    return runs;
  },
});
