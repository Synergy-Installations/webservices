/**
 * „Was ist neu“ in the database: always the list of the operator, whatever
 * company the person who reads is in. Server only.
 */
import NewsItem, { type NewsItemInterface } from "../db/models/newsItem";
import { dbConnect } from "../db/utils/mongodb";
import { runAsCompany } from "../platform/companyContext";
import { isDocumentId, todayInVienna } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import type { NewsInput, NewsView } from "./helpRules";

/** Older ones are of no interest any more. */
const SHOWN = 30;

const atOperator = async <T>(work: () => Promise<T>): Promise<T> => {
  await dbConnect();
  return runAsCompany(OPERATOR_ID, work);
};

const toView = (doc: NewsItemInterface): NewsView => ({
  id: String(doc._id),
  title: doc.title,
  text: doc.text,
  day: doc.day,
  isPublished: !!doc.isPublished,
});

const find = async (filter: Record<string, unknown>, limit: number) =>
  (
    await NewsItem.find(filter)
      .sort({ day: -1, _id: -1 })
      .limit(limit)
      .lean<NewsItemInterface[]>()
  ).map(toView);

/** What people see: published, and not before its day. */
export const publishedNews = (now = new Date()): Promise<NewsView[]> =>
  atOperator(() =>
    find({ isPublished: true, day: { $lte: todayInVienna(now) } }, SHOWN)
  );

/** For the operator: drafts as well. */
export const allNews = (): Promise<NewsView[]> =>
  atOperator(() => find({}, 200));

export const addNews = (input: NewsInput): Promise<NewsView> =>
  atOperator(async () => ({
    ...input,
    id: String((await NewsItem.create(input))._id),
  }));

/** What it was before; null if there is no such entry. */
export const changeNews = (
  id: string,
  input: NewsInput
): Promise<NewsView | null> =>
  atOperator(async () => {
    if (!isDocumentId(id)) return null;
    const before = await NewsItem.findOneAndUpdate(
      { _id: id },
      { $set: input },
      { new: false }
    ).lean<NewsItemInterface>();
    return before && toView(before);
  });

export const removeNews = (id: string): Promise<NewsView | null> =>
  atOperator(async () => {
    if (!isDocumentId(id)) return null;
    const before = await NewsItem.findById(id).lean<NewsItemInterface>();
    if (!before) return null;
    await NewsItem.deleteOne({ _id: id });
    return toView(before);
  });
