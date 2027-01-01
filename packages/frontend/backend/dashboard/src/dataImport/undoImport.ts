/**
 * Takes an import back: what it made goes, what it changed is as before.
 * Only what stands in its entries (ImportEntry) is ever touched, and nothing
 * people work with by now. Server only, in `duringImport`.
 */
import { Types } from "mongoose";
import {
  type AddedData,
  contactKeys,
  readContact,
  withoutAdded,
} from "../daily/contacts";
import Acceptance from "../db/models/acceptance";
import Article, { type ArticleInterface } from "../db/models/article";
import Asset from "../db/models/asset";
import AssistantChat from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import AuditLog from "../db/models/auditLog";
import BillOfMaterials from "../db/models/billOfMaterials";
import Booking from "../db/models/booking";
import Contact, { type ContactInterface } from "../db/models/contact";
import ExtraService from "../db/models/extraService";
import GuestAssignment from "../db/models/guestAssignment";
import HandoverFolder from "../db/models/handoverFolder";
import ImportEntry, {
  type ImportEntryInterface,
} from "../db/models/importEntry";
import type { ImportRunInterface } from "../db/models/importRun";
import IncomingInvoice from "../db/models/incomingInvoice";
import Invoice from "../db/models/invoice";
import InvoiceLetter from "../db/models/invoiceLetter";
import MaterialRequest from "../db/models/materialRequest";
import Message from "../db/models/message";
import Offer from "../db/models/offer";
import Payment from "../db/models/payment";
import ProjectRequest from "../db/models/projectRequest";
import SignedDocument from "../db/models/signedDocument";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Task from "../db/models/task";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import WorkDocument from "../db/models/workDocument";
import WorkTime from "../db/models/workTime";
import type { PurchasePrice } from "../material/article";
import { DeletionRefused } from "../platform/deletionStep";
import { deleteSubmitWithBookings } from "../scheduling/booking";
import { withTransaction } from "../scheduling/transaction";
import { type ProjectFacts, projectFacts } from "./applyRows";
import { paymentIdOf } from "./ids";
import type { TargetCounts, UndoPreview } from "./run";
import type { ImportTarget } from "./targets";

/** At once; enough that a big import does not take hours. */
const CHUNK = 200;
/** Of what stays, so many are named on the page. */
const MAX_NAMED = 50;

type Entry = ImportEntryInterface;
type Verdict =
  | { does: "remove" }
  /** Somebody deleted it already. */
  | { does: "gone" }
  | { does: "changed" }
  | { does: "used"; reason: string };

/** What is in a project only because people work in it. */
const WORK_IN_PROJECTS: readonly [
  { distinct: (field: string, filter: object) => Promise<unknown[]> },
  string,
  /** Only those of them. */
  Record<string, unknown>?,
][] = [
  [Message, "Nachrichten"],
  [Offer, "ein Angebot"],
  [Asset, "Dateien"],
  [ProjectRequest, "etwas Angefordertes"],
  [WorkDocument, "Unterlagen"],
  [SignedDocument, "etwas Unterschriebenes"],
  [Acceptance, "eine Abnahme"],
  [HandoverFolder, "eine Abschlussmappe"],
  [MaterialRequest, "eine Materialanfrage"],
  [ExtraService, "eine Zusatzleistung"],
  [WorkTime, "Arbeitszeiten"],
  [GuestAssignment, "ein Auftrag an eine Subfirma"],
  [IncomingInvoice, "eine Eingangsrechnung"],
  // Opened but nothing asked: that is no conversation.
  [
    AssistantChat,
    "ein Gespräch mit dem Assistenten",
    { lastAt: { $ne: null } },
  ],
  [AssistantPastChat, "ein Gespräch mit dem Assistenten"],
];

const idsOf = (entries: readonly Entry[]) => entries.map(({ docId }) => docId);
const keyOf = (id: unknown) => String(id);

/**
 * Looks at the entries of one import in the order they are taken back.
 * `removing` collects what goes, so that a project is not held by an
 * appointment of the same import.
 */
class Judge {
  private readonly removing = new Set<string>();
  constructor(
    private readonly run: Pick<ImportRunInterface, "_id" | "appliedAt">,
    private readonly withChanged: boolean
  ) {}

  private get since(): Date {
    return this.run.appliedAt ?? new Date();
  }

  async verdicts(entries: readonly Entry[]): Promise<Map<Entry, Verdict>> {
    const found = new Map<Entry, Verdict>();
    for (const group of inRuns(entries)) {
      const verdicts = await this.judge(group[0].target, group[0].does, group);
      group.forEach((entry, index) => {
        const verdict = verdicts[index];
        found.set(entry, verdict);
        if (
          verdict.does === "remove" ||
          (verdict.does === "changed" && this.withChanged)
        ) {
          if (entry.does === "create") this.removing.add(keyOf(entry.docId));
        }
      });
    }
    return found;
  }

  private judge(
    target: ImportTarget,
    does: Entry["does"],
    entries: readonly Entry[]
  ): Promise<Verdict[]> {
    switch (target) {
      case "contact":
        return does === "create"
          ? this.newContacts(entries)
          : this.changedContacts(entries);
      case "project":
        return this.projects(entries);
      case "article":
        return does === "create"
          ? this.newArticles(entries)
          : this.changedPrices(entries);
      case "booking":
        return this.bookings(entries);
      case "task":
        return this.byDate(Task, entries);
      case "invoice":
        return this.invoices(entries);
    }
  }

  private async byDate(
    model: { find: (...args: any[]) => any },
    entries: readonly Entry[]
  ): Promise<Verdict[]> {
    const docs: { _id: unknown; updatedAt?: Date }[] = await model
      .find({ _id: { $in: idsOf(entries) } }, "updatedAt")
      .lean();
    const byId = new Map(docs.map((doc) => [keyOf(doc._id), doc]));
    return entries.map(({ docId }) => {
      const doc = byId.get(keyOf(docId));
      if (!doc) return { does: "gone" };
      return doc.updatedAt && new Date(doc.updatedAt) > this.since
        ? { does: "changed" }
        : { does: "remove" };
    });
  }

  private async newContacts(entries: readonly Entry[]): Promise<Verdict[]> {
    const [docs, projects] = await Promise.all([
      Contact.find(
        { _id: { $in: idsOf(entries) } },
        "updatedAt mergedInto merges"
      ).lean<
        Pick<ContactInterface, "_id" | "updatedAt" | "mergedInto" | "merges">[]
      >(),
      Submit.find({ contactId: { $in: idsOf(entries) } }, "contactId").lean<
        { _id: unknown; contactId: unknown }[]
      >(),
    ]);
    const byId = new Map(docs.map((doc) => [keyOf(doc._id), doc]));
    const inUse = new Set(
      projects
        .filter(({ _id }) => !this.removing.has(keyOf(_id)))
        .map(({ contactId }) => keyOf(contactId))
    );
    return entries.map(({ docId }) => {
      const doc = byId.get(keyOf(docId));
      if (!doc) return { does: "gone" };
      if (inUse.has(keyOf(docId))) {
        return { does: "used", reason: "Dazu gehört ein Projekt, das bleibt." };
      }
      if (doc.mergedInto || doc.merges?.length) {
        return {
          does: "used",
          reason: "Ist mit einem anderen Kontakt zusammengelegt.",
        };
      }
      return new Date(doc.updatedAt) > this.since
        ? { does: "changed" }
        : { does: "remove" };
    });
  }

  /** What was added goes, and nothing else: later changes stay as they are. */
  private async changedContacts(entries: readonly Entry[]): Promise<Verdict[]> {
    const there = new Set(
      (await Contact.distinct("_id", { _id: { $in: idsOf(entries) } })).map(
        keyOf
      )
    );
    return entries.map(({ docId }) => ({
      does: there.has(keyOf(docId)) ? "remove" : "gone",
    }));
  }

  private async projects(entries: readonly Entry[]): Promise<Verdict[]> {
    const ids = idsOf(entries);
    const among = { submitId: { $in: ids } };
    const [there, bookings, invoices, tasks, changed, done, ...work] =
      await Promise.all([
        Submit.find({ _id: { $in: ids } }, "title emailAddress manual").lean<
          ProjectFacts[]
        >(),
        Booking.find({ inquiryId: { $in: ids } }, "inquiryId").lean<
          { _id: unknown; inquiryId: unknown }[]
        >(),
        Invoice.find(among, "submitId").lean<
          { _id: unknown; submitId: unknown }[]
        >(),
        Task.find(among, "submitId").lean<
          { _id: unknown; submitId: unknown }[]
        >(),
        AuditLog.distinct("submitId", {
          ...among,
          createdAt: { $gt: this.since },
        }),
        Step.distinct("submitId", {
          ...among,
          $or: [
            { createdAt: { $gt: this.since } },
            { "tasks.doneAt": { $gt: this.since } },
          ],
        }),
        ...WORK_IN_PROJECTS.map(([model, , only]) =>
          model.distinct("submitId", { ...among, ...only })
        ),
      ]);
    const facts = new Map(there.map((doc) => [keyOf(doc._id), doc]));
    const reasons = new Map<string, string>();
    const note = (found: readonly unknown[], what: string) =>
      found.forEach((id) => {
        if (!reasons.has(keyOf(id))) {
          reasons.set(keyOf(id), `Darin ist inzwischen ${what}.`);
        }
      });
    const staying = (docs: readonly { _id: unknown }[]) =>
      docs.filter(({ _id }) => !this.removing.has(keyOf(_id)));
    WORK_IN_PROJECTS.forEach(([, what], index) =>
      note(work[index] as unknown[], what)
    );
    note(
      staying(bookings).map(
        (doc) => (doc as { inquiryId?: unknown }).inquiryId
      ),
      "ein Termin"
    );
    note(
      staying(invoices).map((doc) => (doc as { submitId?: unknown }).submitId),
      "eine Rechnung"
    );
    note(
      staying(tasks).map((doc) => (doc as { submitId?: unknown }).submitId),
      "eine Aufgabe"
    );
    const isChanged = new Set([...changed, ...done].map(keyOf));
    return entries.map(({ docId, after }) => {
      const doc = facts.get(keyOf(docId));
      if (!doc) return { does: "gone" };
      const reason = reasons.get(keyOf(docId));
      if (reason) return { does: "used", reason };
      const isOther = !!after && projectFacts(doc) !== after.facts;
      return {
        does: isOther || isChanged.has(keyOf(docId)) ? "changed" : "remove",
      };
    });
  }

  private async newArticles(entries: readonly Entry[]): Promise<Verdict[]> {
    const ids = idsOf(entries);
    const texts = ids.map(String);
    const [verdicts, ...used] = await Promise.all([
      this.byDate(Article, entries),
      Offer.distinct("content.lines.articleId", {
        "content.lines.articleId": { $in: texts },
      }),
      BillOfMaterials.distinct("lines.articleId", {
        "lines.articleId": { $in: ids },
      }),
      MaterialRequest.distinct("lines.articleId", {
        "lines.articleId": { $in: texts },
      }),
    ]);
    const inUse = new Set((used.flat() as unknown[]).map(keyOf));
    return verdicts.map((verdict, index) =>
      verdict.does !== "gone" && inUse.has(texts[index])
        ? {
            does: "used",
            reason: "Steht in einem Angebot oder einer Materialliste.",
          }
        : verdict
    );
  }

  private async changedPrices(entries: readonly Entry[]): Promise<Verdict[]> {
    const docs = await Article.find(
      { _id: { $in: idsOf(entries) } },
      "price"
    ).lean<Pick<ArticleInterface, "_id" | "price">[]>();
    const byId = new Map(docs.map((doc) => [keyOf(doc._id), doc]));
    return entries.map(({ docId, after }) => {
      const doc = byId.get(keyOf(docId));
      // Without a price written down it was the same one before.
      if (!doc || !after) return { does: "gone" };
      const price = after.price as PurchasePrice;
      return {
        does:
          doc.price?.cents === price.cents && doc.price.asOf === price.asOf
            ? "remove"
            : "changed",
      };
    });
  }

  private async bookings(entries: readonly Entry[]): Promise<Verdict[]> {
    const docs = await Booking.find(
      { _id: { $in: idsOf(entries) } },
      "updatedAt status"
    ).lean<{ _id: unknown; updatedAt: Date; status: string }[]>();
    const byId = new Map(docs.map((doc) => [keyOf(doc._id), doc]));
    return entries.map(({ docId }) => {
      const doc = byId.get(keyOf(docId));
      if (!doc) return { does: "gone" };
      return new Date(doc.updatedAt) > this.since
        ? { does: "changed" }
        : { does: "remove" };
    });
  }

  private async invoices(entries: readonly Entry[]): Promise<Verdict[]> {
    const ids = idsOf(entries);
    const [docs, letters, payments] = await Promise.all([
      Invoice.find({ _id: { $in: ids } }, "cancelledBy").lean<
        { _id: unknown; cancelledBy?: unknown }[]
      >(),
      InvoiceLetter.distinct("invoiceId", { invoiceId: { $in: ids } }),
      Payment.find({ invoiceId: { $in: ids } }, "invoiceId").lean<
        { _id: unknown; invoiceId: unknown }[]
      >(),
    ]);
    const byId = new Map(docs.map((doc) => [keyOf(doc._id), doc]));
    const written = new Set((letters as unknown[]).map(keyOf));
    const paid = new Set(
      payments
        .filter(
          ({ _id, invoiceId }) => keyOf(_id) !== paymentIdOf(keyOf(invoiceId))
        )
        .map(({ invoiceId }) => keyOf(invoiceId))
    );
    return ids.map((id) => {
      const doc = byId.get(keyOf(id));
      if (!doc) return { does: "gone" };
      if (written.has(keyOf(id))) {
        return { does: "used", reason: "Dazu ging schon ein Brief hinaus." };
      }
      if (paid.has(keyOf(id)) || doc.cancelledBy) {
        return { does: "used", reason: "Dazu ist schon etwas verbucht." };
      }
      return { does: "remove" };
    });
  }
}

/** Neighbours of the same kind together; the order stays. */
function inRuns(entries: readonly Entry[]): Entry[][] {
  const runs: Entry[][] = [];
  for (const entry of entries) {
    const last = runs.at(-1);
    if (last?.[0].target === entry.target && last[0].does === entry.does) {
      last.push(entry);
    } else runs.push([entry]);
  }
  return runs;
}

/** The newest first: an appointment goes before its project. */
const nextEntries = (
  run: Pick<ImportRunInterface, "_id">,
  below: number | null
) =>
  ImportEntry.find({
    runId: run._id,
    state: { $in: ["open", "done"] },
    ...(below === null ? {} : { order: { $lt: below } }),
  })
    .sort({ order: -1 })
    .limit(CHUNK)
    .lean<Entry[]>();

/** What „Zurücknehmen“ would do now. Changes nothing. */
export async function previewUndo(
  run: Pick<ImportRunInterface, "_id" | "appliedAt">
): Promise<UndoPreview> {
  const judge = new Judge(run, false);
  const removes: TargetCounts = {};
  const preview: UndoPreview = {
    removes,
    changed: [],
    changedCount: 0,
    used: [],
    usedCount: 0,
  };
  // Counted as when it was taken over: what was added to something new, or
  // twice to the same, is no second one.
  const ids = new Map<ImportTarget, Record<Entry["does"], Set<string>>>();
  let below: number | null = null;
  for (;;) {
    const entries: Entry[] = await nextEntries(run, below);
    if (!entries.length) break;
    below = entries[entries.length - 1].order;
    const verdicts = await judge.verdicts(entries);
    verdicts.forEach((verdict, { target, does, docId, name }) => {
      if (verdict.does === "remove") {
        const own = ids.get(target) ?? { create: new Set(), change: new Set() };
        own[does].add(keyOf(docId));
        ids.set(target, own);
      } else if (verdict.does === "changed") {
        preview.changedCount += 1;
        if (preview.changed.length < MAX_NAMED) {
          preview.changed.push({ target, name });
        }
      } else if (verdict.does === "used") {
        preview.usedCount += 1;
        if (preview.used.length < MAX_NAMED) {
          preview.used.push({ target, name, reason: verdict.reason });
        }
      }
    });
  }
  ids.forEach(({ create, change }, target) => {
    create.forEach((id) => change.delete(id));
    removes[target] = { created: create.size, changed: change.size };
  });
  return preview;
}

const CHANGED_SINCE = "Wurde inzwischen geändert.";

/**
 * Takes the next entries back. How many it looked at; 0: that was all.
 */
export async function undoNext(
  run: Pick<ImportRunInterface, "_id" | "appliedAt" | "undoChanged">
): Promise<number> {
  const entries = await nextEntries(run, null);
  if (!entries.length) return 0;
  // Group by group: what a project holds is gone before it is looked at.
  for (const group of inRuns(entries)) {
    const verdicts = await new Judge(run, run.undoChanged).verdicts(group);
    const atOnce = ["contact", "article", "task"].includes(group[0].target)
      ? 10
      : 1;
    for (let at = 0; at < group.length; at += atOnce) {
      await Promise.all(
        group.slice(at, at + atOnce).map(async (entry) => {
          const verdict = verdicts.get(entry)!;
          let reason =
            verdict.does === "used"
              ? verdict.reason
              : verdict.does === "changed" && !run.undoChanged
                ? CHANGED_SINCE
                : null;
          if (!reason && verdict.does !== "gone") reason = await remove(entry);
          await ImportEntry.updateOne(
            { _id: entry._id },
            { $set: { state: reason ? "kept" : "undone", reason } }
          );
        })
      );
    }
  }
  return entries.length;
}

/**
 * Else it would look as if somebody had changed it just now, and what the
 * same import made and then added to would stay.
 */
const AS_BEFORE = { timestamps: false } as const;

/** Null: done; else why it stays. */
async function remove(entry: Entry): Promise<string | null> {
  const _id = entry.docId;
  switch (entry.target) {
    case "contact": {
      if (entry.does === "create") {
        await Contact.deleteOne({ _id });
        return null;
      }
      const doc = await Contact.findById(_id).lean<ContactInterface>();
      if (!doc || !entry.after) return null;
      const contact = withoutAdded(
        readContact(doc),
        entry.after as unknown as AddedData
      );
      await Contact.updateOne(
        { _id },
        { $set: { ...contact, ...contactKeys(contact) } },
        AS_BEFORE
      );
      return null;
    }
    case "project":
      // Only the one this import made, whatever the entry says.
      if (!(await Submit.exists({ _id, importId: entry.runId }))) return null;
      try {
        await deleteSubmitWithBookings(String(_id));
        return null;
      } catch (error) {
        if (error instanceof DeletionRefused) return error.message;
        throw error;
      }
    case "article":
      if (entry.does === "create") await Article.deleteOne({ _id });
      else if (entry.before) {
        await Article.updateOne({ _id }, { $set: entry.before }, AS_BEFORE);
      }
      return null;
    case "booking":
      await withTransaction(async (session) => {
        await TeamDayOccupancy.deleteMany({ bookingId: _id }, { session });
        await Booking.deleteOne({ _id, importId: entry.runId }, { session });
      });
      return null;
    case "task":
      await Task.deleteOne({ _id });
      return null;
    case "invoice":
      await Payment.deleteOne({ _id: paymentIdOf(String(_id)) });
      await Invoice.deleteOne({
        _id,
        importId: new Types.ObjectId(String(entry.runId)),
      });
      return null;
  }
}
