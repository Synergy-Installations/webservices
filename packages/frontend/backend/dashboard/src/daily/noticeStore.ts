/** „Mitteilungen“ in the database, in the company of the frame. Server only. */
import { Types } from "mongoose";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import NoticeModel, { type NoticeInterface } from "../db/models/notice";
import PersonalSetup, {
  type PersonalSetupInterface,
} from "../db/models/personalSetup";
import SubmitModel from "../db/models/submit";
import { isDocumentId } from "../platform/inputs";
import {
  NOTICE_LIST_LIMIT,
  type NoticeList,
  type NoticeSettings,
  readNoticeSettings,
  STANDARD_NOTICES,
} from "./notices";

const toObjectId = (id: string) => new Types.ObjectId(id);

export async function settingsOf(
  userIds: readonly string[]
): Promise<Map<string, NoticeSettings>> {
  const docs = await PersonalSetup.find(
    { userId: { $in: userIds.map(toObjectId) } },
    "userId notices"
  ).lean<PersonalSetupInterface[]>();
  const stored = new Map(docs.map((doc) => [String(doc.userId), doc.notices]));
  return new Map(userIds.map((id) => [id, readNoticeSettings(stored.get(id))]));
}

export const ownSettings = async (userId: string): Promise<NoticeSettings> =>
  (await settingsOf([userId])).get(userId) ?? STANDARD_NOTICES;

export async function saveOwnSettings(
  userId: string,
  settings: NoticeSettings
): Promise<void> {
  await PersonalSetup.updateOne(
    { userId },
    { $set: { notices: settings, updatedAt: new Date() } },
    { upsert: true }
  );
}

export async function muteProject(
  userId: string,
  submitId: string,
  isMuted: boolean
): Promise<void> {
  const settings = await ownSettings(userId);
  const others = settings.muted.filter((id) => id !== submitId);
  await saveOwnSettings(
    userId,
    readNoticeSettings({
      ...settings,
      muted: isMuted ? [...others, submitId] : others,
    })
  );
  if (isMuted) await readNotices(userId, { submitId });
}

interface Project {
  _id: unknown;
  title?: string | null;
  data?: unknown;
  manual?: unknown;
}

/** Names of these Anfragen, only of those that match the filter. */
export async function projectNames(
  submitIds: readonly unknown[],
  readable: Record<string, unknown> = {}
): Promise<Map<string, string>> {
  if (!submitIds.length) return new Map();
  const projects = await SubmitModel.find(
    { $and: [{ _id: { $in: submitIds } }, readable] },
    SUBMIT_HEADING_FIELDS
  ).lean<Project[]>();
  return new Map(
    projects.map((project) => [String(project._id), submitHeading(project)])
  );
}

/** Newest first. Nothing of an Anfrage the person may no longer open. */
export async function listNotices(
  userId: string,
  readable: Record<string, unknown>
): Promise<NoticeList> {
  const [docs, { muted }] = await Promise.all([
    NoticeModel.find({ userId: toObjectId(userId), inDashboard: true })
      .sort({ at: -1, _id: -1 })
      .limit(NOTICE_LIST_LIMIT)
      .lean<NoticeInterface[]>(),
    ownSettings(userId),
  ]);
  const names = await projectNames(
    docs.flatMap(({ submitId }) => submitId ?? []),
    readable
  );
  const rows = docs
    .filter(({ submitId }) => !submitId || names.has(String(submitId)))
    .map((doc) => {
      const submitId = doc.submitId ? String(doc.submitId) : null;
      return {
        _id: String(doc._id),
        occasion: doc.occasion,
        text: doc.text,
        path: doc.path,
        submitId,
        projectName: submitId ? (names.get(submitId) ?? null) : null,
        at: new Date(doc.at).toISOString(),
        isNew: !doc.readAt,
        isMuted: !!submitId && muted.includes(submitId),
      };
    });
  return { rows, unread: rows.filter(({ isNew }) => isNew).length };
}

/** What was read is not mailed any more either. */
export async function readNotices(
  userId: string,
  which: { id: string } | { about: string } | { submitId: string } | "all"
): Promise<void> {
  const filter =
    which === "all"
      ? {}
      : "id" in which
        ? { _id: which.id }
        : "about" in which
          ? { about: which.about }
          : { submitId: toObjectId(which.submitId) };
  if ("_id" in filter && !isDocumentId(filter._id)) return;
  await NoticeModel.updateMany(
    { userId: toObjectId(userId), readAt: null, ...filter },
    { $set: { readAt: new Date(), mailAt: null, appAt: null } }
  );
}

/** Somebody left the company or this Anfrage. */
export async function dropNoticesOf(
  userId: string,
  submitId?: string
): Promise<void> {
  await NoticeModel.deleteMany({
    userId: toObjectId(userId),
    ...(submitId ? { submitId: toObjectId(submitId) } : {}),
  });
}
