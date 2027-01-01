/**
 * Every hour, in each company: sends what was collected or waited for the
 * end of quiet hours, and once a day tells people about tasks that are due.
 * Server only.
 */
import { canReadSubmit, deriveAccess } from "../auth/access";
import { isFirstRun } from "../db/models/jobRun";
import NoticeModel, { type NoticeInterface } from "../db/models/notice";
import SubmitModel from "../db/models/submit";
import TaskModel, { type TaskInterface } from "../db/models/task";
import UserModel from "../db/models/user";
import { findCompany } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { membersById } from "../platform/companyMembers";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { deliver } from "./deliver";
import { viennaHour } from "./notices";
import { projectNames } from "./noticeStore";
import { announce, digestTime } from "./notify";

/** People in one run; the others come with the next one. */
const MAX_PEOPLE = 200;
const DAY_MS = 24 * 60 * 60_000;

export interface NoticeRun {
  mails: number;
  failed: number;
  dueTasks: number;
}

/** Only of Anfragen the person may still open when the mail goes out. */
async function stillReadable(
  userId: string,
  waiting: readonly NoticeInterface[]
): Promise<NoticeInterface[]> {
  const submitIds = waiting.flatMap(({ submitId }) => submitId ?? []);
  if (!submitIds.length) return [...waiting];
  const [user, members, company, submits] = await Promise.all([
    UserModel.findById(userId, "createdUserAuthId emailAddress").lean<{
      createdUserAuthId?: string | null;
      emailAddress?: string;
    }>(),
    membersById([userId]),
    findCompany(currentCompanyId()),
    SubmitModel.find(
      { _id: { $in: submitIds } },
      "emailAddress members visibility"
    ).lean<({ _id: unknown } & Parameters<typeof canReadSubmit>[1])[]>(),
  ]);
  if (!user || !company) return [];
  const member = members.get(userId);
  const ctx = deriveAccess({
    userId: user.createdUserAuthId ?? "",
    dbUserId: userId,
    accessRights: member?.accessRights,
    montageTeamId: member?.montageTeamId,
    company,
  });
  const readable = new Set<string>();
  for (const submit of submits) {
    // The address of an account is verified by Clerk.
    const addresses = async () =>
      user.createdUserAuthId && user.emailAddress ? [user.emailAddress] : [];
    if (await canReadSubmit(ctx, submit, addresses)) {
      readable.add(String(submit._id));
    }
  }
  return waiting.filter(
    ({ submitId }) => !submitId || readable.has(String(submitId))
  );
}

/** One mail to each person whose time has come. */
export async function sendCollected(
  now = new Date()
): Promise<Pick<NoticeRun, "mails" | "failed">> {
  const due = await NoticeModel.find({ mailAt: { $ne: null, $lte: now } })
    .sort({ at: -1 })
    .limit(5_000)
    .lean<NoticeInterface[]>();
  const byPerson = new Map<string, NoticeInterface[]>();
  for (const notice of due) {
    const userId = String(notice.userId);
    byPerson.set(userId, [...(byPerson.get(userId) ?? []), notice]);
  }
  const result = { mails: 0, failed: 0 };
  for (const [userId, waiting] of Array.from(byPerson).slice(0, MAX_PEOPLE)) {
    // Taken before it goes out: a second run at the same time finds nothing.
    const { modifiedCount } = await NoticeModel.updateMany(
      { _id: { $in: waiting.map(({ _id }) => _id) }, mailAt: { $ne: null } },
      { $set: { mailAt: null } }
    );
    if (!modifiedCount) continue;
    const readable = await stillReadable(userId, waiting);
    if (!readable.length) continue;
    const names = await projectNames(
      readable.flatMap(({ submitId }) => submitId ?? [])
    );
    const isSent = await deliver("email", {
      userId,
      notices: readable.map((notice) => ({
        occasion: notice.occasion,
        text: notice.text,
        path: notice.path,
        projectName: names.get(String(notice.submitId)) ?? null,
      })),
    });
    result[isSent ? "mails" : "failed"]++;
    if (isSent) continue;
    // Nothing went out: again with the next run, for a week at most.
    await NoticeModel.updateMany(
      {
        _id: { $in: readable.map(({ _id }) => _id) },
        at: { $gt: new Date(now.getTime() - 8 * DAY_MS) },
      },
      { $set: { mailAt: new Date(now.getTime() + 30 * 60_000) } }
    );
  }
  return result;
}

/**
 * The phones of customers who hear of news once a week, and of those whose
 * quiet hours are over: one notification for everything that is new.
 */
export async function sendCollectedPhones(now = new Date()): Promise<number> {
  const due = await NoticeModel.find({ appAt: { $ne: null, $lte: now } })
    .sort({ at: -1 })
    .limit(5_000)
    .lean<NoticeInterface[]>();
  const byPerson = new Map<string, NoticeInterface[]>();
  for (const notice of due) {
    const userId = String(notice.userId);
    byPerson.set(userId, [...(byPerson.get(userId) ?? []), notice]);
  }
  let sent = 0;
  for (const [userId, waiting] of Array.from(byPerson).slice(0, MAX_PEOPLE)) {
    const { modifiedCount } = await NoticeModel.updateMany(
      { _id: { $in: waiting.map(({ _id }) => _id) }, appAt: { $ne: null } },
      { $set: { appAt: null } }
    );
    const [first, ...others] = modifiedCount
      ? await stillReadable(userId, waiting)
      : [];
    if (!first) continue;
    await deliver("app", {
      userId,
      notices: [
        {
          occasion: "progress",
          text: first.text,
          path: others.length ? "/dashboard/mitteilungen" : first.path,
          projectName: null,
        },
      ],
    });
    sent++;
  }
  return sent;
}

/** Tasks of „Alle Aufgaben“ that are due today, once. */
export async function tellDueTasks(now = new Date()): Promise<number> {
  if (!(await isFeatureOn("allTasks"))) return 0;
  const today = todayInVienna(now);
  const tasks = await TaskModel.find(
    { dueDate: today, state: { $ne: "done" }, assigneeId: { $ne: null } },
    "title submitId assigneeId"
  ).lean<TaskInterface[]>();
  for (const task of tasks) {
    await announce({
      to: [String(task.assigneeId)],
      notices: [
        {
          occasion: "due",
          text: `Heute fällig: ${task.title}`,
          path: `/dashboard/aufgaben?aufgabe=${task._id}`,
          submitId: task.submitId ? String(task.submitId) : null,
          key: `task:${task._id}`,
        },
      ],
      now,
    });
  }
  return tasks.length;
}

export async function runNotices(now = new Date()): Promise<NoticeRun> {
  let dueTasks = 0;
  const { hour } = await digestTime();
  if (
    viennaHour(now).hour === hour &&
    (await isFirstRun("notices", todayInVienna(now)))
  ) {
    dueTasks = await tellDueTasks(now);
    const { keepDays } = await featureConfig("notificationCenter");
    await NoticeModel.deleteMany({
      at: { $lt: new Date(now.getTime() - keepDays * DAY_MS) },
    });
  }
  // Apart from the mails: one does not keep the other from going out.
  await sendCollectedPhones(now).catch((error) =>
    console.error("PHONES_NOT_TOLD", error)
  );
  return { dueTasks, ...(await sendCollected(now)) };
}
