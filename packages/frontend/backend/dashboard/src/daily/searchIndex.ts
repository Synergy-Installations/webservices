/**
 * Keeps the entries of „Suche“ up to date. Server only.
 *
 * A project whose `searchIndexedAt` is missing is not in the index, or
 * something in it changed: every changing request below `submits/[id]` takes
 * the mark away (`markForSearch`, called by `projectRoute`), and the next
 * search puts the project in again.
 */
import AssetModel from "../db/models/asset";
import ChatModel from "../db/models/chat";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import MessageModel from "../db/models/message";
import OfferModel, { type OfferInterface } from "../db/models/offer";
import SearchEntryModel from "../db/models/searchEntry";
import StepModel from "../db/models/step";
import SubmitModel from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import { answersText } from "../documents/answersText";
import { submitHeading } from "../auth/invitations";
import { servicesOf } from "../services/ofProject";
import { manualEntryOf } from "../submits/manualSubmit";
import { contactOfSubmit, personName } from "./contacts";
import { entriesOf, MAX_INDEXED_MESSAGES, type ProjectContent } from "./search";

const OPEN = { searchIndexedAt: null };
/** Projects read at the same time. */
const AT_ONCE = 5;

/** Something in this project changed. Never fails what changed it. */
export async function markForSearch(submitId: string): Promise<void> {
  try {
    await dbConnect();
    await SubmitModel.updateOne(
      { _id: submitId, searchIndexedAt: { $ne: null } },
      { $unset: { searchIndexedAt: 1 } }
    );
  } catch (error) {
    console.error("SEARCH_MARK_FAILED", error);
  }
}

/**
 * Puts projects that are not in the index into it, the newest first, until
 * the time is up. `readable`: only among these ({}: all).
 */
export async function refreshIndex(
  readable: Record<string, unknown>,
  { limit = 40, millis = 2_500 }: { limit?: number; millis?: number } = {}
): Promise<{ pending: number }> {
  await dbConnect();
  const until = Date.now() + millis;
  const wanted = { $and: [readable, OPEN] };
  const open = await SubmitModel.find(wanted, "_id")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean<{ _id: unknown }[]>();
  for (let at = 0; at < open.length && Date.now() < until; at += AT_ONCE) {
    await Promise.all(
      open.slice(at, at + AT_ONCE).map(({ _id }) => indexProject(String(_id)))
    );
  }
  return {
    pending: open.length ? await SubmitModel.countDocuments(wanted) : 0,
  };
}

async function indexProject(submitId: string): Promise<void> {
  // First the mark: what changes while this reads takes it away again.
  const submit = await SubmitModel.findOneAndUpdate(
    { _id: submitId, ...OPEN },
    { $set: { searchIndexedAt: new Date() } }
  ).lean<Record<string, any>>();
  if (!submit) return;
  try {
    const entries = entriesOf(await readProject(submitId, submit));
    await SearchEntryModel.deleteMany({ submitId });
    if (!entries.length) return;
    await SearchEntryModel.insertMany(
      entries.map((entry) => ({
        ...entry,
        submitId,
        refId: entry.refId || submitId,
      })),
      // Somebody else did the same project at the same moment.
      { ordered: false }
    ).catch((error) => {
      if (error?.code !== 11000) throw error;
    });
  } catch (error) {
    console.error("SEARCH_INDEX_FAILED", submitId, error);
    await markForSearch(submitId);
  }
}

const DAY_ONE = new Date(0);
const dateOf = (value: unknown): Date =>
  value ? new Date(value as string) : DAY_ONE;

async function readProject(
  submitId: string,
  submit: Record<string, any>
): Promise<ProjectContent> {
  const of = { submitId };
  const [steps, chats, messages, assets, offers, invoices] = await Promise.all([
    StepModel.find(of, "title description tasks createdAt").lean<any[]>(),
    ChatModel.find(of, "title createdAt").lean<any[]>(),
    MessageModel.find(
      { ...of, deletedAt: null },
      "message assets stepId chatId createdAt"
    )
      .sort({ createdAt: -1 })
      .limit(MAX_INDEXED_MESSAGES)
      .lean<any[]>(),
    AssetModel.find(of, "asset description").lean<any[]>(),
    OfferModel.find(of).lean<OfferInterface[]>(),
    InvoiceModel.find(of).lean<InvoiceInterface[]>(),
  ]);
  const contact = contactOfSubmit(submit);
  return {
    title: submitHeading(submit),
    person: [
      personName(contact),
      ...contact.emails,
      ...contact.phones.flatMap((phone) => [phone, phone.replace(/\D/g, "")]),
      ...contact.addresses.map(({ text }) => text),
    ],
    answers: [
      answersText(submit.data),
      ...(manualEntryOf(submit)?.services ?? []),
      ...servicesOf(submit).map(({ name }) => name),
    ].join("\n"),
    at: dateOf(submit.createdAt),
    steps: steps.map((step) => ({
      id: String(step._id),
      title: step.title ?? "",
      description: step.description,
      tasks: (step.tasks ?? []).map(({ title }: { title: string }) => title),
      at: dateOf(step.createdAt),
    })),
    chats: chats.map((chat) => ({
      id: String(chat._id),
      title: chat.title ?? "",
      at: dateOf(chat.createdAt),
    })),
    messages: messages.map((message) => ({
      placeId: String(message.stepId ?? message.chatId),
      text: message.message ?? "",
      files: (message.assets ?? []).map(
        ({ name }: { name?: string }) => name ?? ""
      ),
      at: dateOf(message.createdAt),
    })),
    files: assets.map((entry) => ({
      id: String(entry._id),
      name: entry.asset?.name ?? "",
      description: entry.description ?? "",
      at: dateOf(entry.asset?.createdAt),
    })),
    offers: offers.map(({ _id, number, content, updatedAt }) => ({
      id: String(_id),
      texts: [number, content?.title, content?.recipient].map((t) => t ?? ""),
      at: dateOf(updatedAt),
    })),
    invoices: invoices.map(({ _id, number, content, updatedAt }) => ({
      id: String(_id),
      texts: [
        number,
        content?.title,
        content?.recipient,
        content?.offerNumber,
      ].map((text) => text ?? ""),
      at: dateOf(updatedAt),
    })),
  };
}
