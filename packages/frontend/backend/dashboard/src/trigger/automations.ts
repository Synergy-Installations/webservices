import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every hour: the rules of each company that wait for a day („5 Tage nach …“,
 * „jeden Montag“). They run from the hour on that the company has set, each
 * once per occasion; what the cap per hour holds back follows an hour later.
 *
 * Along with it: conversations with the assistant follow the rule that
 * counts for them, files nobody has sorted go (assistant/upkeep.ts), and
 * customers and teams are reminded of what is still missing
 * (requests/reminderRun.ts). Imports that nobody is at go on or are tidied
 * away (dataImport/importWork.ts).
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
    const { assistantUpkeep } = await import("../assistant/upkeep");
    const { runRequestReminders } = await import("../requests/reminderRun");
    const { importEverywhere } = await import("../dataImport/importWork");
    const { COMPANY_STATES } = await import("../platform/companyRules");
    // One after the other, and neither keeps the other from its turn.
    const [rules, upkeep, reminders, imports] = [
      await settled(forEachCompany("automations", () => runTimedRules())),
      await settled(
        forEachCompany("assistantUpkeep", () => assistantUpkeep(), [
          ...COMPANY_STATES,
        ])
      ),
      await settled(
        forEachCompany("requestReminders", () => runRequestReminders())
      ),
      await settled(importEverywhere(60_000)),
    ];
    if (rules.status === "fulfilled") {
      logger.info("Rules", { runs: rules.value });
    }
    for (const part of [rules, upkeep, reminders, imports]) {
      if (part.status === "rejected") throw part.reason;
    }
    return rules.status === "fulfilled" ? rules.value : [];
  },
});

const settled = async <T>(work: Promise<T>): Promise<PromiseSettledResult<T>> =>
  (await Promise.allSettled([work]))[0];
