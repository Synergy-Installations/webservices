import { logger, schedules } from "@trigger.dev/sdk/v3";
import { parseReminderMode } from "../orders/stepReminder";

/**
 * Every morning: one mail to everybody who is responsible for steps that are
 * due or overdue.
 *
 * Off until STEP_DUE_REMINDER is set in the Trigger.dev environment:
 *   "dry-run" — only counts whom it would remind (check the run output)
 *   "on"      — sends the mails
 * „An Aufgaben erinnern“ on the settings page has to be on as well; the
 * number of days before the date is set there. Also needs MONGODB_URI, the
 * SMTP_* settings and DASHBOARD_ORIGIN (e.g. "https://www.example.com") for
 * the links. Database modules are imported lazily, see
 * montageCalendarSync.ts.
 */
export const stepDueReminder = schedules.task({
  id: "step-due-reminder",
  cron: { pattern: "30 6 * * *", timezone: "Europe/Vienna" },
  maxDuration: 300,
  // A second try could not send a mail twice, but it would hide a problem.
  retry: { maxAttempts: 1 },
  run: async () => {
    const mode = parseReminderMode(process.env.STEP_DUE_REMINDER);
    if (mode === "off") {
      logger.info("Step reminders are off (STEP_DUE_REMINDER).");
      return { mode };
    }
    const origin = process.env.DASHBOARD_ORIGIN?.trim() ?? "";
    if (!/^https?:\/\/\S+$/.test(origin)) {
      throw new Error("DASHBOARD_ORIGIN is missing: the mails need links");
    }
    const { dbConnect } = await import("../db/utils/mongodb");
    const { readFeatures } = await import("../platform/featureStore");
    await dbConnect();
    // Read directly: if the database does not answer, nothing is sent.
    const { active, config } = (await readFeatures()).taskReminders;
    if (!active) {
      logger.info("Step reminders are switched off on the settings page.");
      return { mode: "off" as const };
    }
    const { sendStepReminders } = await import("../orders/stepReminderRun");
    const result = await sendStepReminders({
      mode,
      origin,
      daysBefore: (config as { daysBefore: number }).daysBefore,
      log: (message, data) => logger.warn(message, data),
    });
    return { mode, ...result };
  },
});
