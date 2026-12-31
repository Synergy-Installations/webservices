import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * „Mitteilungen“: every hour the mails that were collected or waited for the
 * end of somebody's quiet hours. Each company has its own. Needs MONGODB_URI
 * and the SMTP_* settings.
 */
export const notices = schedules.task({
  id: "notices",
  cron: { pattern: "0 * * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  retry: { maxAttempts: 1 },
  run: async () => {
    const { readFeatures } = await import("../platform/featureStore");
    const { forEachCompany } = await import("../platform/eachCompany");
    const { runNotices } = await import("../daily/noticeRun");
    const runs = await forEachCompany("notices", async () => {
      // Read directly: if the database does not answer, nothing is sent.
      const { active } = (await readFeatures()).notificationCenter;
      return active ? { active, ...(await runNotices()) } : { active };
    });
    logger.info("Notices", { runs });
    return runs;
  },
});
