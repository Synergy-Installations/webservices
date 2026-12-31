/**
 * The daily reminder: one mail per person with all their due steps. Server
 * only, started by trigger/stepDueReminder.ts. Logs carry ids and numbers,
 * never names or addresses.
 */
import { MemberAccessShape, mayBeAssignee } from "../auth/access";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "../auth/invitations";
import { normalizeEmailAddress } from "../auth/emailAddress";
import { dashboardLinks } from "../auth/participants";
import Step from "../db/models/step";
import StepReminder from "../db/models/stepReminder";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import User from "../db/models/user";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { stepReminderMail } from "../helper/api/email/stepReminderMail";
import { membersById } from "../platform/companyMembers";
import { emitEvent } from "../platform/events";
import { formatDay, todayInVienna } from "../platform/inputs";
import { addDays, doneStepIds, OrderedStep } from "./stepDue";
import { remindersByPerson } from "./stepReminder";
import { ownText } from "../builder/ownText";
import { tell } from "../daily/notify";

interface StoredStep extends OrderedStep {
  title?: string;
  dueDate: string;
  assigneeId: unknown;
  members?: MemberAccessShape[];
}

export interface ReminderRunResult {
  people: number;
  steps: number;
  sent: number;
  /** Got today's mail before. */
  skipped: number;
  failed: number;
}

export async function sendStepReminders(input: {
  daysBefore: number;
  /** Address of the dashboard, e.g. "https://www.example.com". */
  origin: string;
  now?: Date;
  log?: (message: string, data?: Record<string, unknown>) => void;
}): Promise<ReminderRunResult> {
  const now = input.now ?? new Date();
  const today = todayInVienna(now);
  const steps = await Step.find(
    {
      assigneeId: { $ne: null },
      dueDate: { $type: "string", $lte: addDays(today, input.daysBefore) },
    },
    "title submitId order dueDate assigneeId members"
  ).lean<StoredStep[]>();
  const submitIds = Array.from(
    new Set(steps.map((step) => String(step.submitId)))
  );
  const [submits, allSteps] = await Promise.all([
    Submit.find(
      { _id: { $in: submitIds }, ...NOT_SAMPLE },
      `${SUBMIT_HEADING_FIELDS} currentStepId emailAddress`
    ).lean<
      {
        _id: unknown;
        currentStepId?: unknown;
        emailAddress?: string;
        title?: string;
        data?: unknown;
        manual?: unknown;
      }[]
    >(),
    Step.find({ submitId: { $in: submitIds } }, "submitId order").lean<
      OrderedStep[]
    >(),
  ]);
  const submitById = new Map(submits.map((s) => [String(s._id), s]));
  const done = doneStepIds(
    allSteps,
    new Map(
      submits.map((submit) => [
        String(submit._id),
        submit.currentStepId ? String(submit.currentStepId) : null,
      ])
    )
  );
  const reminders = remindersByPerson(
    steps
      .filter((step) => submitById.has(String(step.submitId)))
      .map((step) => ({
        _id: String(step._id),
        submitId: String(step.submitId),
        title: step.title?.trim() || "Schritt ohne Titel",
        dueDate: step.dueDate,
        assigneeId: String(step.assigneeId),
      })),
    done,
    today,
    input.daysBefore
  );

  const responsible = Array.from(reminders.keys());
  const [users, members] = await Promise.all([
    User.find(
      { _id: { $in: responsible } },
      "firstName lastName emailAddress"
    ).lean<
      {
        _id: unknown;
        firstName?: string | null;
        lastName?: string | null;
        emailAddress?: string | null;
      }[]
    >(),
    membersById(responsible),
  ]);
  const stepById = new Map(steps.map((step) => [String(step._id), step]));
  const result: ReminderRunResult = {
    people: 0,
    steps: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  };

  for (const user of users) {
    const userId = String(user._id);
    const address = normalizeEmailAddress(user.emailAddress ?? "");
    // Only steps this person still may be responsible for.
    const items = (reminders.get(userId) ?? []).filter((item) => {
      const submit = submitById.get(item.submitId);
      const isCustomer =
        !!address && normalizeEmailAddress(submit?.emailAddress) === address;
      return mayBeAssignee(
        { id: userId, accessRights: members.get(userId)?.accessRights },
        stepById.get(item._id),
        isCustomer ? userId : null
      );
    });
    if (!items.length || !address) continue;
    result.people += 1;
    result.steps += items.length;

    try {
      await StepReminder.create({ userId, day: today, createdAt: now });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
      result.skipped += 1;
      continue;
    }
    // Once per step: on the first day after its deadline.
    for (const item of items) {
      if (item.dueDate !== addDays(today, -1)) continue;
      await emitEvent("stepOverdue", {
        submitId: item.submitId,
        byUserId: null,
        stepId: item._id,
        assigneeId: userId,
        dueDate: item.dueDate,
      });
    }
    const mailNow = await tell({
      to: [userId],
      notices: items.map((item) => ({
        occasion: "due" as const,
        text: item.isOverdue
          ? `Überfällig seit ${formatDay(item.dueDate)}: ${item.title}`
          : `Fällig am ${formatDay(item.dueDate)}: ${item.title}`,
        path: `/dashboard/submits/${item.submitId}/steps/${item._id}/general`,
        submitId: item.submitId,
        about: item._id,
        key: `due:${item._id}`,
      })),
      now,
    });
    if (!mailNow.has(userId)) continue;
    const linkTo = (submitId: string) =>
      dashboardLinks({ origin: input.origin, locale: "at-AT", submitId });
    try {
      await sendDashboardMail(
        user.emailAddress as string,
        stepReminderMail(
          {
            name: user.firstName || user.lastName ? personLabel(user) : "",
            items: items.map((item) => ({
              projectName: submitHeading(submitById.get(item.submitId) ?? {}),
              stepTitle: item.title,
              dueDate: item.dueDate,
              isOverdue: item.isOverdue,
              url: linkTo(item.submitId).stepUrl(item._id),
            })),
            dashboardUrl: `${input.origin.replace(/\/+$/, "")}/at-AT/dashboard`,
          },
          await ownText("stepReminder")
        )
      );
      result.sent += 1;
    } catch (error) {
      // The note stays: a mail too few is better than two.
      result.failed += 1;
      input.log?.("Reminder not sent", {
        userId,
        reason: (error as { code?: unknown } | null)?.code ?? "unknown",
      });
    }
  }
  return result;
}
