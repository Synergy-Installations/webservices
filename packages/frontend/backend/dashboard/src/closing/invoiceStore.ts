/**
 * Reads and writes invoices. Server only. Every write names the state it
 * expects in its filter; the content of a released invoice is in no update.
 */
import type { ClientSession } from "mongoose";
import { Types } from "mongoose";
import InvoiceModel, { InvoiceInterface } from "../db/models/invoice";
import InvoiceCounter from "../db/models/invoiceCounter";
import ProjectClosing from "../db/models/projectClosing";
import { inTransaction } from "../db/utils/inTransaction";
import { dbConnect } from "../db/utils/mongodb";
import type { Company } from "../platform/company";
import { todayInVienna } from "../platform/inputs";
import { ownDocumentId } from "../platform/perCompany";
import {
  Author,
  editDraft,
  newDraft,
  onlyDraft,
  Release,
  releaseDraft,
  ReleaseResult,
  withdraw,
} from "../platform/release";
import { ClosingError } from "./closingStore";
import {
  cancellationOf,
  formatInvoiceNumber,
  Invoice,
  INVOICE_KINDS,
  InvoiceContent,
  invoiceProblems,
  isLastInvoice,
  isValidInvoice,
  ONLY_AN_ENTRY,
  seriesProblems,
} from "./invoice";

const GONE = () =>
  new ClosingError("Diese Rechnung gibt es nicht mehr. Bitte neu laden.", 404);
const CHANGED = () =>
  new ClosingError(
    "Die Rechnung hat sich inzwischen geändert. Bitte neu laden und noch einmal versuchen."
  );

const released = (result: ReleaseResult): Release => {
  if ("error" in result) throw new ClosingError(result.error);
  return result.release;
};

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const toInvoice = (doc: InvoiceInterface): Invoice => ({
  _id: String(doc._id),
  submitId: String(doc.submitId),
  number: doc.number ?? null,
  issuedOn: doc.issuedOn ?? null,
  release: plain(doc.release),
  content: plain(doc.content),
  issuer: doc.issuer ?? null,
  cancels: doc.cancels ? plain(doc.cancels) : null,
  cancelledBy: doc.cancelledBy ? plain(doc.cancelledBy) : null,
  ...(doc.importId ? { isImported: true as const } : {}),
  pdf: doc.pdf ? { filePath: doc.pdf.filePath, name: doc.pdf.name } : null,
  revision: doc.revision ?? 0,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

/** An invoice of this Anfrage; ids of other Anfragen find nothing. */
export interface InvoiceKey {
  submitId: string;
  invoiceId: string;
}
const keyOf = ({ submitId, invoiceId }: InvoiceKey) => ({
  _id: new Types.ObjectId(invoiceId),
  submitId: new Types.ObjectId(submitId),
});

/** All invoices of an Anfrage, the newest first. */
export async function invoicesOfSubmit(
  submitId: string,
  session: ClientSession | null = null
): Promise<Invoice[]> {
  await dbConnect();
  const docs = await InvoiceModel.find({ submitId })
    .sort({ createdAt: -1 })
    .session(session)
    .lean<InvoiceInterface[]>();
  return docs.map(toInvoice);
}

export async function findInvoice(key: InvoiceKey): Promise<Invoice> {
  await dbConnect();
  const doc = await InvoiceModel.findOne(keyOf(key)).lean<InvoiceInterface>();
  if (!doc) throw GONE();
  return toInvoice(doc);
}

export async function createInvoice(
  submitId: string,
  content: InvoiceContent,
  by: Author,
  /** To a company the own one worked for: `submitId` is that job. */
  { isForJob = false }: { isForJob?: boolean } = {}
): Promise<Invoice> {
  await dbConnect();
  const doc = await InvoiceModel.create({
    submitId,
    ...(isForJob ? { isForJob } : {}),
    release: newDraft(by),
    content,
  });
  return toInvoice(doc.toObject());
}

/** Saves a draft; refused if somebody else saved in the meantime. */
export async function saveInvoiceDraft(
  key: InvoiceKey,
  revision: number,
  content: InvoiceContent,
  by: Author
): Promise<Invoice> {
  const before = await findInvoice(key);
  if (before.revision !== revision) throw CHANGED();
  const doc = await InvoiceModel.findOneAndUpdate(
    { ...keyOf(key), ...onlyDraft, revision },
    {
      $set: { content, release: released(editDraft(before.release, by)) },
      $inc: { revision: 1 },
    },
    { new: true, runValidators: true }
  ).lean<InvoiceInterface>();
  if (!doc) throw CHANGED();
  return toInvoice(doc);
}

/** Only what has never had a number. */
export async function deleteInvoiceDraft(key: InvoiceKey): Promise<Invoice> {
  await dbConnect();
  const doc = await InvoiceModel.findOneAndDelete({
    ...keyOf(key),
    ...onlyDraft,
  }).lean<InvoiceInterface>();
  if (!doc) {
    throw new ClosingError(
      "Löschen lässt sich nur ein Entwurf. Eine freigegebene Rechnung wird storniert."
    );
  }
  return toInvoice(doc);
}

const counterIdOf = (now: Date) =>
  ownDocumentId(`invoices-${todayInVienna(now).slice(0, 4)}`);

/** Outside: two first invoices of a year at once must not both create it. */
const ensureCounter = (now: Date) =>
  InvoiceCounter.updateOne(
    { _id: counterIdOf(now) },
    { $setOnInsert: { value: 0 } },
    { upsert: true }
  );

/**
 * The next number. Only inside of the transaction that releases: if anything
 * fails, the number was never given, and there is no gap.
 */
async function nextNumber(
  prefix: string,
  now: Date,
  session: ClientSession
): Promise<string> {
  const year = todayInVienna(now).slice(0, 4);
  const taken = await importedNumbers(session);
  // One that came with an import is already somebody's: the next one then.
  for (;;) {
    const counter = await InvoiceCounter.findOneAndUpdate(
      { _id: counterIdOf(now) },
      { $inc: { value: 1 } },
      { new: true, session }
    ).lean<{ value: number }>();
    if (!counter) throw new Error("The invoice counter is gone");
    const number = formatInvoiceNumber(prefix, year, counter.value);
    if (!taken.has(number)) return number;
  }
}

const importedNumbers = async (
  session: ClientSession
): Promise<ReadonlySet<string | null>> =>
  new Set(
    (
      await InvoiceModel.find({ importId: { $type: "objectId" } }, "number")
        .session(session)
        .lean<{ number: string | null }[]>()
    ).map(({ number }) => number)
  );

interface ReleaseOptions {
  by: Author;
  issuer: Company;
  /** „RE“ */
  prefix: string;
  now?: Date;
}

/**
 * Releases a draft and gives it its number. Checks inside of the transaction
 * what the law wants and how it fits to the other invoices of the project.
 */
export async function releaseInvoice(
  key: InvoiceKey,
  revision: number,
  {
    by,
    issuer,
    prefix,
    needsSecondPerson,
    isForJob = false,
    now = new Date(),
  }: ReleaseOptions & {
    needsSecondPerson: boolean;
    /** Belongs to a job at another company: there is no project to close. */
    isForJob?: boolean;
  }
): Promise<{ before: Invoice; invoice: Invoice }> {
  await dbConnect();
  await ensureCounter(now);
  const today = todayInVienna(now);
  return inTransaction(async (session) => {
    const all = await invoicesOfSubmit(key.submitId, session);
    const before = all.find(({ _id }) => _id === key.invoiceId);
    if (!before) throw GONE();
    if (before.revision !== revision) throw CHANGED();
    const problems = [
      ...invoiceProblems(before.content, issuer, today),
      ...seriesProblems(before, all),
    ];
    if (problems.length) throw new ClosingError(problems.join(" "), 400);
    const release = released(
      releaseDraft(before.release, by, needsSecondPerson, now)
    );
    // Written, not only read: so nobody opens the project at the same moment.
    const closing = isForJob
      ? { matchedCount: 1 }
      : await ProjectClosing.updateOne(
          {
            submitId: key.submitId,
            ...(isLastInvoice(before.content.kind)
              ? { closedAt: { $ne: null } }
              : {}),
          },
          { $inc: { revision: 1 } },
          { session }
        );
    if (isLastInvoice(before.content.kind) && !closing.matchedCount) {
      throw new ClosingError(
        "Zuerst das Projekt abschließen, dann die Rechnung freigeben."
      );
    }
    const doc = await InvoiceModel.findOneAndUpdate(
      { ...keyOf(key), ...onlyDraft, revision },
      {
        $set: {
          number: await nextNumber(prefix, now, session),
          issuedOn: today,
          issuer,
          release,
        },
        $inc: { revision: 1 },
      },
      { new: true, session }
    ).lean<InvoiceInterface>();
    if (!doc) throw CHANGED();
    return { before, invoice: toInvoice(doc) };
  });
}

/**
 * Takes a released invoice back: a Stornorechnung with its own number, and
 * the note at the old one. Its content stays as it was.
 */
export async function cancelInvoice(
  key: InvoiceKey,
  reason: string,
  {
    by,
    issuer,
    prefix,
    isForJob = false,
    now = new Date(),
  }: ReleaseOptions & { isForJob?: boolean }
): Promise<{ before: Invoice; invoice: Invoice; cancellation: Invoice }> {
  await dbConnect();
  await ensureCounter(now);
  const today = todayInVienna(now);
  return inTransaction(async (session) => {
    const all = await invoicesOfSubmit(key.submitId, session);
    const before = all.find(({ _id }) => _id === key.invoiceId);
    if (!before) throw GONE();
    if (before.isImported) throw new ClosingError(ONLY_AN_ENTRY);
    if (!isValidInvoice(before) || !before.number || !before.issuedOn) {
      throw new ClosingError(
        before.cancelledBy
          ? `Die Rechnung ist schon storniert (${before.cancelledBy.number}).`
          : "Stornieren lässt sich nur eine freigegebene Rechnung."
      );
    }
    const user = all.find(
      (other) =>
        isValidInvoice(other) &&
        other.content.deductions.some(
          ({ invoiceId }) => invoiceId === before._id
        )
    );
    if (user) {
      throw new ClosingError(
        `Sie ist in der ${INVOICE_KINDS[user.content.kind]} ${user.number} abgezogen. Bitte zuerst diese stornieren.`
      );
    }
    const number = await nextNumber(prefix, now, session);
    const [created] = await InvoiceModel.create(
      [
        {
          submitId: key.submitId,
          ...(isForJob ? { isForJob } : {}),
          number,
          issuedOn: today,
          issuer,
          release: released(releaseDraft(newDraft(by), by, false, now)),
          content: cancellationOf(before),
          cancels: {
            invoiceId: before._id,
            number: before.number,
            day: before.issuedOn,
            reason,
          },
        },
      ],
      { session }
    );
    const doc = await InvoiceModel.findOneAndUpdate(
      { ...keyOf(key), "release.state": "released", cancelledBy: null },
      {
        $set: {
          release: released(withdraw(before.release, by, now)),
          cancelledBy: {
            invoiceId: String(created._id),
            number,
            day: today,
          },
        },
        $inc: { revision: 1 },
      },
      { new: true, session }
    ).lean<InvoiceInterface>();
    if (!doc) throw CHANGED();
    return {
      before,
      invoice: toInvoice(doc),
      cancellation: toInvoice(created.toObject()),
    };
  });
}

/** Keeps the PDF of an issued invoice; the first one stays. */
export async function noteInvoicePdf(
  key: InvoiceKey,
  pdf: NonNullable<Invoice["pdf"]>
): Promise<void> {
  await InvoiceModel.updateOne(
    { ...keyOf(key), number: { $type: "string" }, pdf: null },
    { $set: { pdf } }
  );
}
