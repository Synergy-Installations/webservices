import { logger, schedules } from "@trigger.dev/sdk/v3";

/**
 * Every morning: one mail to everybody who is responsible for steps that are
 * due or overdue.
 *
 * „An Aufgaben erinnern“ on the settings page switches it on and off and has
 * the number of days before the date, for each company. Needs MONGODB_URI and the SMTP_*
 * settings; DASHBOARD_ORIGIN only for another address than the website.
 * Database modules are imported lazily, see montageCalendarSync.ts.
 */
export const stepDueReminder = schedules.task({
  id: "step-due-reminder",
  cron: { pattern: "30 6 * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  // A second try could not send a mail twice, but it would hide a problem.
  retry: { maxAttempts: 1 },
  run: async () => {
    const { readFeatures } = await import("../platform/featureStore");
    const { backgroundOrigin } = await import("../platform/companyIdentity");
    const { forEachCompany } = await import("../platform/eachCompany");
    const { sendStepReminders } = await import("../orders/stepReminderRun");
    const runs = await forEachCompany("step-due-reminder", async () => {
      // Read directly: if the database does not answer, nothing is sent.
      const { active, config } = (await readFeatures()).taskReminders;
      if (!active) return { active };
      const result = await sendStepReminders({
        origin: await backgroundOrigin(),
        daysBefore: (config as { daysBefore: number }).daysBefore,
        log: (message, data) => logger.warn(message, data),
      });
      return { active, ...result };
    });
    logger.info("Step reminders", { runs });
    return runs;
  },
});
