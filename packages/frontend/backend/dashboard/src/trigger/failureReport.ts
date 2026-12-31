import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * „Fehlerbericht“: every morning one mail about what went wrong since the
 * last one, only if there was anything; for each company one of its own. Needs
 * MONGODB_URI and the SMTP_* settings.
 */
export const failureReport = schedules.task({
  id: "failure-report",
  cron: { pattern: "0 7 * * *", timezone: "Europe/Vienna" },
  maxDuration: 120,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { sendFailureReport } = await import("../closing/failures");
    const { backgroundOrigin } = await import("../platform/companyIdentity");
    const { forEachCompany } = await import("../platform/eachCompany");
    const runs = await forEachCompany("failure-report", async () =>
      sendFailureReport(await backgroundOrigin())
    );
    logger.info("Failure report", { runs });
    return runs;
  },
});
