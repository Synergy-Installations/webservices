import { logger, schedules } from "@trigger.dev/sdk/v3";

/** Where the links lead, unless DASHBOARD_ORIGIN says otherwise. */
const PUBLIC_ORIGIN = "https://synergie.cc";

/**
 * „Fehlerbericht“: every morning one mail about what went wrong since the
 * last one, only if there was anything. Needs MONGODB_URI and the SMTP_*
 * settings.
 */
export const failureReport = schedules.task({
  id: "failure-report",
  cron: { pattern: "0 7 * * *", timezone: "Europe/Vienna" },
  maxDuration: 120,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { sendFailureReport } = await import("../closing/failures");
    const result = await sendFailureReport(
      process.env.DASHBOARD_ORIGIN?.trim() || PUBLIC_ORIGIN
    );
    logger.info("Failure report", { ...result });
    return result;
  },
});
