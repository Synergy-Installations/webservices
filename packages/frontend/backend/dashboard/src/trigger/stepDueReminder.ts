import { logger, schedules } from "@trigger.dev/sdk/v3";

/** Where the links lead, unless DASHBOARD_ORIGIN says otherwise. */
const PUBLIC_ORIGIN = "https://synergie.cc";

/**
 * Every morning: one mail to everybody who is responsible for steps that are
 * due or overdue.
 *
 * „An Aufgaben erinnern“ on the settings page switches it on and off and has
 * the number of days before the date. Needs MONGODB_URI and the SMTP_*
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
    const { dbConnect } = await import("../db/utils/mongodb");
    const { readFeatures } = await import("../platform/featureStore");
    await dbConnect();
    // Read directly: if the database does not answer, nothing is sent.
    const { active, config } = (await readFeatures()).taskReminders;
    if (!active) {
      logger.info("Step reminders are switched off on the settings page.");
      return { active };
    }
    const { sendStepReminders } = await import("../orders/stepReminderRun");
    const result = await sendStepReminders({
      origin: process.env.DASHBOARD_ORIGIN?.trim() || PUBLIC_ORIGIN,
      daysBefore: (config as { daysBefore: number }).daysBefore,
      log: (message, data) => logger.warn(message, data),
    });
    return { active, ...result };
  },
});
