import type { ClientSession, Types } from "mongoose";
import CheckNote from "../db/models/checkNote";
import Failure from "../db/models/failure";
import Invoice from "../db/models/invoice";
import InvoiceLetter from "../db/models/invoiceLetter";
import Payment from "../db/models/payment";
import ProjectClosing from "../db/models/projectClosing";
import {
  deleteBy,
  DeletionRefused,
  DeletionStep,
} from "../platform/deletionStep";

export const INVOICE_KEPT =
  "Zu dieser Anfrage gibt es eine freigegebene Rechnung. Rechnungen müssen sieben Jahre aufbewahrt werden, darum lässt sich die Anfrage nicht löschen.";

/**
 * Drafts go. An issued invoice stops the whole deletion: it has to be kept
 * by law. The drafts are deleted in the same transaction that a release
 * would write, so an invoice released at the same moment is not lost.
 */
const deleteInvoices: DeletionStep = {
  model: Invoice.modelName,
  run: async (submitId: Types.ObjectId, session: ClientSession) => {
    const issued = await Invoice.findOne(
      { submitId, "release.state": { $ne: "draft" } },
      "_id"
    )
      .session(session)
      .lean();
    if (issued) throw new DeletionRefused(INVOICE_KEPT);
    await Invoice.deleteMany({ submitId }, { session });
  },
};

/**
 * Invoices and closing data of an Anfrage that go when it is deleted.
 * Add with `deleteBy(Model)`.
 */
export const CLOSING_DELETION: readonly DeletionStep[] = [
  deleteInvoices,
  // There are none without an issued invoice, which stops everything.
  deleteBy(Payment),
  deleteBy(InvoiceLetter),
  deleteBy(ProjectClosing),
  deleteBy(CheckNote),
  deleteBy(Failure),
];
