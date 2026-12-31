import GuestAssignment from "../db/models/guestAssignment";
import IncomingInvoice from "../db/models/incomingInvoice";
import {
  deleteBy,
  DeletionRefused,
  DeletionStep,
} from "../platform/deletionStep";

/** Invoices that arrived have to be kept by law, like the own ones. */
const keepIncoming: DeletionStep = {
  model: IncomingInvoice.modelName,
  run: async (submitId, session) => {
    if (
      await IncomingInvoice.findOne({ submitId }, "_id").session(session).lean()
    ) {
      throw new DeletionRefused(
        "Zu dieser Anfrage gibt es eine Rechnung einer Subfirma. Rechnungen müssen sieben Jahre aufbewahrt werden, darum lässt sich die Anfrage nicht löschen."
      );
    }
  },
};

/** Kunden und Subfirmen: a job without its project is none. */
export const PORTAL_DELETION: readonly DeletionStep[] = [
  keepIncoming,
  deleteBy(GuestAssignment),
];
