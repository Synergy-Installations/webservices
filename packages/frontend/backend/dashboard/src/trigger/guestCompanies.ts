import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every morning, for each company: jobs of other companies end some days
 * after their last day, and a mail goes out before a licence, insurance or
 * course runs out. The numbers of days are on the settings page
 * („Subfirmen“). Needs MONGODB_URI and the SMTP_* settings, like
 * stepDueReminder.ts.
 */
export const guestCompanies = schedules.task({
  id: "guest-companies",
  cron: { pattern: "15 6 * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { backgroundOrigin } = await import("../platform/companyIdentity");
    const { forEachCompany } = await import("../platform/eachCompany");
    const { endOverdueJobs, remindOfQualifications } =
      await import("../portal/guestRuns");
    // Also where the function is off by now: what was given away still ends.
    const runs = await forEachCompany(
      "guest-companies",
      async () => {
        const origin = await backgroundOrigin();
        return {
          ended: await endOverdueJobs(origin),
          reminded: await remindOfQualifications(origin),
        };
      },
      ["active", "readOnly"]
    );
    logger.info("Guest companies", { runs });
    return runs;
  },
});
