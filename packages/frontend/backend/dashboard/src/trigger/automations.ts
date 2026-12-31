import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every hour: the rules of each company that wait for a day („5 Tage nach …“,
 * „jeden Montag“). They run from the hour on that the company has set, each
 * once per occasion; what the cap per hour holds back follows an hour later.
 *
 * Needs MONGODB_URI and the SMTP_* settings; DASHBOARD_ORIGIN only for
 * another address than the website. Rules for what happens right now do not
 * need this task.
 */
export const automations = schedules.task({
  id: "automations",
  cron: { pattern: "17 * * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  // Every occasion is noted before anything is done, so nothing runs twice.
  retry: { maxAttempts: 1 },
  run: async () => {
    const { runTimedRules } = await import("../builder/runAutomations");
    const { forEachCompany } = await import("../platform/eachCompany");
    const runs = await forEachCompany("automations", () => runTimedRules());
    logger.info("Rules", { runs });
    return runs;
  },
});
