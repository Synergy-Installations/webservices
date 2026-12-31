/**
 * The one door for everything people are told: it puts the notice behind
 * their bell and says who gets a mail now, as each of them wants it. While
 * „Mitteilungen“ is switched off nothing changes: everybody gets their mail
 * as always, and with „Mitteilungen aufs Handy“ their phone tells them.
 * Server only.
 */
import { Types } from "mongoose";
import { loadSetup } from "../builder/setupStore";
import NoticeModel from "../db/models/notice";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { areMailsOff } from "../platform/withoutMails";
import { deliver } from "./deliver";
import {
  choiceFor,
  type NoticeText,
  type Route,
  routeNotice,
  type Weekday,
} from "./notices";
import { projectNames, settingsOf } from "./noticeStore";

export interface Tell {
  /** Mongo `User._id` of people with an account. */
  to: readonly string[];
  /** Mostly one; all of the same occasion. */
  notices: readonly NoticeText[];
  /** Their phones hear about it another way (`tellPhones`). */
  withoutPhones?: boolean;
  now?: Date;
}

export async function digestTime() {
  const { digestHour, digestDay } = await featureConfig("notificationCenter");
  return { hour: digestHour, day: digestDay as Weekday };
}

/** Newer news of the same thing takes the place of the older one. */
async function store(
  userId: string,
  notice: NoticeText,
  route: Route,
  now: Date
): Promise<void> {
  const mailAt = route.mail instanceof Date ? route.mail : null;
  if (!route.dashboard && !mailAt) return;
  const write = () =>
    NoticeModel.updateOne(
      { userId: new Types.ObjectId(userId), key: notice.key },
      {
        $set: {
          occasion: notice.occasion,
          text: notice.text,
          path: notice.path,
          submitId: notice.submitId
            ? new Types.ObjectId(notice.submitId)
            : null,
          about: notice.about ?? null,
          inDashboard: route.dashboard,
          at: now,
          readAt: route.isQuiet ? now : null,
          mailAt,
        },
      },
      { upsert: true }
    );
  await write().catch((error: { code?: number }) => {
    // Two at the same moment: the entry is there now.
    if (error?.code !== 11000) throw error;
    return write();
  });
}

/** Hands them to the phones of these people, all at once. Never throws. */
async function toPhones(
  people: ReadonlyMap<string, readonly NoticeText[]>
): Promise<void> {
  await Promise.all(
    Array.from(people, ([userId, notices]) =>
      deliver("app", {
        userId,
        // Names stay in the dashboard: the screen may be locked.
        notices: notices.map((notice) => ({ ...notice, projectName: null })),
      })
    )
  );
}

/**
 * Only for the phones, for what has its mails and its people of its own: the
 * Montagetermine. Everybody's settings count here, too. Never throws.
 */
export async function tellPhones({
  to,
  notices,
  now = new Date(),
}: Tell): Promise<void> {
  const people = Array.from(new Set(to));
  if (!people.length || !notices.length || areMailsOff()) return;
  try {
    if (!(await isFeatureOn("notificationCenter"))) {
      return await toPhones(new Map(people.map((id) => [id, notices])));
    }
    const [settings, standards, digest] = await Promise.all([
      settingsOf(people),
      loadSetup("notices"),
      digestTime(),
    ]);
    const wanted = people.map((id): [string, NoticeText[]] => [
      id,
      notices.filter(({ occasion, submitId }) => {
        const own = settings.get(id)!;
        const choice = choiceFor(occasion, standards, own);
        return routeNotice({ choice, settings: own, submitId, digest, now })
          .app;
      }),
    ]);
    await toPhones(new Map(wanted.filter(([, own]) => own.length)));
  } catch (error) {
    console.error("PHONES_NOT_TOLD", notices[0].occasion, error);
  }
}

/**
 * For mails the program always sent. Returns to whom the caller sends it
 * now; the others wanted it otherwise. Never throws: if something is wrong
 * here, everybody gets the mail.
 */
export async function tell({
  to,
  notices,
  withoutPhones = false,
  now = new Date(),
}: Tell): Promise<Set<string>> {
  const people = Array.from(new Set(to));
  const everybody = new Set(people);
  const [first] = notices;
  if (!people.length || !first) return everybody;
  // In the sample project nothing happened that anybody has to know.
  if (areMailsOff()) return new Set();
  try {
    if (!(await isFeatureOn("notificationCenter"))) {
      if (!withoutPhones) {
        await toPhones(new Map(people.map((id) => [id, notices])));
      }
      return everybody;
    }
    const [settings, standards, digest] = await Promise.all([
      settingsOf(people),
      loadSetup("notices"),
      digestTime(),
    ]);
    const mailNow = new Set<string>();
    const forPhones = new Map<string, NoticeText[]>();
    for (const userId of people) {
      const own = settings.get(userId)!;
      const forApp: NoticeText[] = [];
      for (const notice of notices) {
        const route = routeNotice({
          choice: choiceFor(notice.occasion, standards, own),
          settings: own,
          submitId: notice.submitId,
          digest,
          now,
        });
        if (route.mail === "now") mailNow.add(userId);
        if (route.app) forApp.push(notice);
        await store(userId, notice, route, now);
      }
      if (forApp.length && !withoutPhones) forPhones.set(userId, forApp);
    }
    await toPhones(forPhones);
    return mailNow;
  } catch (error) {
    console.error("NOTICES_NOT_TOLD", first.occasion, error);
    return everybody;
  }
}

/**
 * For what never had a mail of its own: whoever wants one gets the sentence
 * and a link. Does nothing while „Mitteilungen“ is switched off.
 */
export async function announce(input: Tell): Promise<void> {
  if (!input.to.length || !(await isFeatureOn("notificationCenter"))) return;
  const mailNow = await tell(input);
  if (!mailNow.size) return;
  const names = await projectNames(
    input.notices.flatMap(({ submitId }) => submitId ?? [])
  );
  const notices = input.notices.map((notice) => ({
    ...notice,
    projectName: names.get(notice.submitId ?? "") ?? null,
  }));
  for (const userId of Array.from(mailNow)) {
    await deliver("email", { userId, notices });
  }
}
