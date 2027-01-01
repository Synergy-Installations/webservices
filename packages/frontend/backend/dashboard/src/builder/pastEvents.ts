/**
 * When something happened, read from what is stored: for rules that act some
 * days later, and to try out a rule. Server only.
 *
 * Nothing is written down for it beforehand, so it also knows what happened
 * before a rule was there. What leaves no day behind (a message that was
 * deleted) is simply not found.
 */
import { Types } from "mongoose";
import Asset from "../db/models/asset";
import AuditLog from "../db/models/auditLog";
import Booking from "../db/models/booking";
import InvoiceModel from "../db/models/invoice";
import Message from "../db/models/message";
import OfferModel from "../db/models/offer";
import ProjectClosing from "../db/models/projectClosing";
import ProjectRequest from "../db/models/projectRequest";
import Step from "../db/models/step";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import type { EventName } from "../platform/eventNames";
import type { RequestStep } from "../requests/request";

export interface PastEvent {
  /** Names it for good: „offerSent:<id>“. */
  key: string;
  submitId: string;
  at: Date;
}

interface Span {
  from: Date;
  to: Date;
}
type Doc = Record<string, any>;

/** More than that nobody wants to look at, or send. */
const MAX_EVENTS = 1000;

const within = ({ from, to }: Span) => ({ $gte: from, $lt: to });

/** „release.sent.at“ of a document. */
const readPath = (doc: Doc, path: string): any =>
  path.split(".").reduce<any>((value, key) => value?.[key], doc);

/** What an import created is no news (platform/viaImport.ts). */
const NOT_IMPORTED = { importId: null };

const stored =
  (
    model: { find: (...args: any[]) => any },
    /** Field with the day; also what is read of the document. */
    field: string,
    filter: Record<string, unknown> = {},
    submitField = "submitId"
  ) =>
  async (name: EventName, span: Span): Promise<PastEvent[]> => {
    const docs: Doc[] = await model
      .find({ ...filter, [field]: within(span) }, `${field} ${submitField}`)
      .sort({ [field]: 1 })
      .limit(MAX_EVENTS)
      .lean();
    return docs.map((doc) => ({
      key: `${name}:${String(doc._id)}`,
      submitId: String(doc[submitField]),
      at: new Date(readPath(doc, field)),
    }));
  };

/** An appointment of an Anfrage that had one before is a moved one. */
const bookings =
  (isMoved: boolean) =>
  async (name: EventName, span: Span): Promise<PastEvent[]> => {
    const found = await stored(
      Booking,
      "createdAt",
      NOT_IMPORTED,
      "inquiryId"
    )(name, span);
    const all: Doc[] = found.length
      ? await Booking.find(
          { inquiryId: { $in: found.map(({ submitId }) => submitId) } },
          "inquiryId createdAt"
        ).lean()
      : [];
    return found.filter(
      ({ submitId, at }) =>
        all.some(
          (other) =>
            String(other.inquiryId) === submitId &&
            new Date(other.createdAt) < at
        ) === isMoved
    );
  };

/** What is noted in the history of „Anforderungen“, each time it happened. */
const requests =
  (...steps: RequestStep[]) =>
  async (name: EventName, span: Span): Promise<PastEvent[]> => {
    const docs: Doc[] = await ProjectRequest.find(
      { "history.at": within(span) },
      "submitId history"
    )
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return docs.flatMap((doc) =>
      (doc.history ?? []).flatMap((entry: Doc) => {
        const at = new Date(entry.at);
        return steps.includes(entry.what) && at >= span.from && at < span.to
          ? [
              {
                key: `${name}:${String(doc._id)}:${at.getTime()}`,
                submitId: String(doc.submitId),
                at,
              },
            ]
          : [];
      })
    );
  };

const FINDERS: Record<
  EventName,
  (name: EventName, span: Span) => Promise<PastEvent[]>
> = {
  submitCreated: stored(Submit, "createdAt", NOT_IMPORTED, "_id"),
  stepChanged: async (name, span) => {
    const entries: Doc[] = await AuditLog.find(
      {
        entityType: "submit",
        createdAt: within(span),
        changes: {
          $elemMatch: { field: "currentStepId", before: { $ne: null } },
        },
      },
      "submitId entityId createdAt changes"
    )
      .sort({ createdAt: 1 })
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return entries
      .filter((entry) =>
        // Not when the step was only taken away.
        entry.changes.some(
          (change: Doc) => change.field === "currentStepId" && change.after
        )
      )
      .map((entry) => ({
        key: `${name}:${String(entry._id)}`,
        submitId: String(entry.submitId ?? entry.entityId),
        at: new Date(entry.createdAt),
      }));
  },
  taskDone: async (name, span) => {
    const steps: Doc[] = await Step.find(
      { "tasks.doneAt": within(span) },
      "submitId tasks"
    )
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return steps.flatMap((step) =>
      (step.tasks ?? []).flatMap((task: Doc) => {
        const at = task.done && task.doneAt ? new Date(task.doneAt) : null;
        return at && at >= span.from && at < span.to
          ? [
              {
                key: `${name}:${String(step._id)}:${task.id}`,
                submitId: String(step.submitId),
                at,
              },
            ]
          : [];
      })
    );
  },
  stepOverdue: async (name, span) => {
    const dayOf = (at: Date) => at.toISOString().slice(0, 10);
    const steps: Doc[] = await Step.find(
      {
        assigneeId: { $ne: null },
        dueDate: { $gte: dayOf(span.from), $lt: dayOf(span.to) },
      },
      "submitId dueDate"
    )
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return steps.map((step) => ({
      key: `${name}:${String(step._id)}:${step.dueDate}`,
      submitId: String(step.submitId),
      at: new Date(`${step.dueDate}T22:00:00Z`),
    }));
  },
  messageCreated: stored(Message, "createdAt", { deletedAt: null }),
  // A file has no day of its own; its id does.
  fileAdded: async (name, span) => {
    const idAt = (at: Date) =>
      Types.ObjectId.createFromTime(Math.floor(at.getTime() / 1000));
    const files: Doc[] = await Asset.find(
      { _id: { $gte: idAt(span.from), $lt: idAt(span.to) } },
      "submitId"
    )
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return files.map((file) => ({
      key: `${name}:${String(file._id)}`,
      submitId: String(file.submitId),
      at: new Types.ObjectId(String(file._id)).getTimestamp(),
    }));
  },
  offerSent: stored(OfferModel, "release.sent.at"),
  offerAccepted: stored(OfferModel, "answer.at", { "answer.accepted": true }),
  offerDeclined: stored(OfferModel, "answer.at", { "answer.accepted": false }),
  bookingCreated: bookings(false),
  bookingMoved: bookings(true),
  bookingCancelled: stored(
    Booking,
    "updatedAt",
    { status: "cancelled" },
    "inquiryId"
  ),
  invoiceReleased: stored(InvoiceModel, "release.released.at", {
    isForJob: { $ne: true },
    ...NOT_IMPORTED,
  }),
  invoicePaid: stored(InvoiceModel, "paidAt", { isForJob: { $ne: true } }),
  projectClosed: stored(ProjectClosing, "closedAt"),
  requestCreated: requests("created"),
  requestAnswered: requests("answered", "replaced"),
  requestAccepted: requests("accepted"),
  requestOverdue: async (name, span) => {
    const dayOf = (at: Date) => at.toISOString().slice(0, 10);
    const late: Doc[] = await ProjectRequest.find(
      { overdueFor: { $gte: dayOf(span.from), $lt: dayOf(span.to) } },
      "submitId overdueFor"
    )
      .limit(MAX_EVENTS)
      .lean<Doc[]>();
    return late.map((doc) => ({
      key: `${name}:${String(doc._id)}:${doc.overdueFor}`,
      submitId: String(doc.submitId),
      at: new Date(`${doc.overdueFor}T22:00:00Z`),
    }));
  },
  // Whether it was the last one is only known in that moment.
  requestsComplete: async () => [],
};

/** In the order it happened. */
export async function pastEvents(
  name: EventName,
  span: Span
): Promise<PastEvent[]> {
  const found = await FINDERS[name](name, span);
  return found
    .filter(({ submitId }) => Types.ObjectId.isValid(submitId))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Projects that are not closed, the newest first. Not those from an import:
 * nobody has said that their customers are to be written to every week.
 */
export async function openProjectIds(): Promise<string[]> {
  const closed: Doc[] = await ProjectClosing.find(
    { closedAt: { $ne: null } },
    "submitId"
  ).lean<Doc[]>();
  const submits: Doc[] = await Submit.find(
    {
      _id: { $nin: closed.map(({ submitId }) => submitId) },
      ...NOT_SAMPLE,
      ...NOT_IMPORTED,
    },
    "_id"
  )
    .sort({ createdAt: -1 })
    .limit(MAX_EVENTS)
    .lean<Doc[]>();
  return submits.map(({ _id }) => String(_id));
}
