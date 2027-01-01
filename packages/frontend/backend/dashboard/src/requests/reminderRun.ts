/**
 * Every hour, in each company: reminds of what is still missing, tells once
 * that a deadline is over, and the office when nobody answers at all. Hangs
 * on the task for the rules (trigger/automations.ts). Server only.
 */
import ProjectClosing from "../db/models/projectClosing";
import ProjectRequest, {
  type ProjectRequestInterface,
} from "../db/models/projectRequest";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { viennaHour } from "../daily/notices";
import { emitEvent } from "../platform/events";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { mayRemindAt, type Reminder, reminderFor } from "./reminders";
import { isLate, type StoredRequest } from "./request";
import { tellAsked, tellGivenUp } from "./requestNotices";
import { asRequest, noteOnce, noteReminder } from "./requestStore";

/** In one run; the others come an hour later. */
const MAX_REQUESTS = 2000;

export interface ReminderRun {
  overdue: number;
  reminded: number;
  givenUp: number;
}

/** Of projects that are still going on. */
async function waitingRequests(): Promise<StoredRequest[]> {
  const docs = await ProjectRequest.find({ state: { $in: ["open", "again"] } })
    .sort({ dueDate: 1, _id: 1 })
    .limit(MAX_REQUESTS)
    .lean<ProjectRequestInterface[]>();
  const submitIds = Array.from(
    new Set(docs.map(({ submitId }) => String(submitId)))
  );
  if (!submitIds.length) return [];
  const [submits, closed] = await Promise.all([
    Submit.find({ _id: { $in: submitIds }, ...NOT_SAMPLE }, "_id").lean<
      { _id: unknown }[]
    >(),
    ProjectClosing.find(
      { submitId: { $in: submitIds }, closedAt: { $ne: null } },
      "submitId"
    ).lean<{ submitId: unknown }[]>(),
  ]);
  const ended = new Set(closed.map(({ submitId }) => String(submitId)));
  const going = new Set(
    submits.map(({ _id }) => String(_id)).filter((id) => !ended.has(id))
  );
  return docs.map(asRequest).filter(({ submitId }) => going.has(submitId));
}

export async function runRequestReminders(
  now: Date = new Date()
): Promise<ReminderRun> {
  const run: ReminderRun = { overdue: 0, reminded: 0, givenUp: 0 };
  if (!(await isFeatureOn("customerRequests"))) return run;
  const settings = await featureConfig("customerRequests");
  if (!mayRemindAt(viennaHour(now).hour, settings.remindHour)) return run;
  const today = todayInVienna(now);
  const waiting = await waitingRequests();

  for (const request of waiting) {
    const { submitId, dueDate } = request;
    if (!isLate(request, today) || request.overdueFor === dueDate) continue;
    if (!(await noteOnce(request, "overdueFor", dueDate as string))) continue;
    run.overdue++;
    await emitEvent("requestOverdue", {
      submitId,
      byUserId: null,
      requestId: request._id,
    });
  }

  // One mail for everything of a project, not one for each thing.
  const groups = new Map<string, StoredRequest[]>();
  for (const request of waiting) {
    const reminder = reminderFor(request, settings, today);
    if (!reminder || !(await isMine(request, reminder, today))) continue;
    const key = `${reminder}:${request.submitId}`;
    groups.set(key, [...(groups.get(key) ?? []), request]);
  }
  for (const [key, requests] of Array.from(groups)) {
    const reminder = key.split(":")[0] as Reminder;
    try {
      if (reminder === "giveUp") {
        await tellGivenUp(requests[0].submitId, requests);
        run.givenUp += requests.length;
      } else {
        await tellAsked(requests, reminder);
        run.reminded += requests.length;
      }
    } catch (error) {
      // The other projects still get theirs.
      console.error("REQUEST_REMINDER_FAILED", requests[0].submitId, error);
    }
  }
  return run;
}

/** Noted before it goes out: a second run at the same time finds nothing. */
const isMine = (
  request: StoredRequest,
  reminder: Reminder,
  today: string
): Promise<boolean> =>
  reminder === "giveUp"
    ? noteOnce(request, "gaveUpOn", today)
    : noteReminder(request, today, {
        counts: reminder === "late",
        byUserId: null,
      });
