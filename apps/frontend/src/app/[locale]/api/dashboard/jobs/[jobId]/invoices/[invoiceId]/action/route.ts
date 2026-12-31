import { NextRequest } from "next/server";
import {
  INVOICE_LIMITS,
  invoiceName,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  cancelInvoice,
  findInvoice,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { GuestProblem } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { atOwner } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { tellOtherSide } from "@com.synergy/frontend-backend-dashboard/portal/guestMails";
import { parseNote } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import {
  arrivedOf,
  deliverInvoice,
  moveIncoming,
  sendInvoice,
} from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { recordChanges } from "../../../../../_audit";
import { companyRoute } from "../../../../../_company";
import { guestFailed } from "../../../../../_guests";
import {
  badRequest,
  notFound,
  readJsonBody,
} from "../../../../../_submitWrite";
import { closingFailed } from "../../../../../submits/[id]/closing/_closing";
import { refuse } from "../../../../../settings/_settings";
import { answerJobInvoices, openJobInvoices } from "../../_jobInvoices";

type Context = { params: { jobId: string; invoiceId: string } };

/**
 * `{ action: "send", revision }`: the invoice gets its number and arrives at
 * the other company; for one with a number it only arrives, if it did not
 * before. `{ action: "answer", text }` to a question from there.
 * `{ action: "cancel", reason }`: a Stornorechnung.
 */
async function handlePost(req: NextRequest, { params }: Context) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  const { job, ctx } = gate;
  const { invoiceId } = params;
  if (!isDocumentId(invoiceId)) return notFound();
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const key = { submitId: String(job._id), invoiceId };
  const { origin } = req.nextUrl;
  const record = (name: string, after: string) =>
    recordChanges(
      ctx,
      { entityType: "invoice", entityId: invoiceId },
      "update",
      "release",
      [{ key: "Rechnung", before: null, after }],
      name
    );
  try {
    const invoice = await findInvoice(key);
    if (body.action === "send") {
      if (invoice.number) {
        await deliverInvoice(job, invoice, ctx);
      } else {
        if (typeof body.revision !== "number") return badRequest();
        const sent = await sendInvoice(job, invoiceId, body.revision, ctx);
        await record(invoiceName(sent), "gesendet");
        await tellOtherSide(job, "invoiceSent", origin, "", sent.number!);
      }
      return await answerJobInvoices(job, 200, invoiceId);
    }
    if (body.action === "answer") {
      const note = parseNote(body.text);
      if ("error" in note) return refuse({ text: note.error });
      await atOwner(job, () =>
        moveIncoming(
          { assignmentId: job._id, invoiceId },
          "answer",
          "guest",
          ctx,
          {
            text: note.value,
          }
        )
      );
      await tellOtherSide(
        job,
        "invoiceAnswered",
        origin,
        note.value,
        invoice.number ?? ""
      );
      return await answerJobInvoices(job, 200, invoiceId);
    }
    if (body.action === "cancel") {
      const reason = readText(body.reason).slice(0, INVOICE_LIMITS.reason);
      if (!reason) {
        return refuse({ reason: "Bitte den Grund dazuschreiben." });
      }
      const [issuer, { numberPrefix }, arrived] = await Promise.all([
        loadCompany(),
        featureConfig("invoiceDrafts"),
        arrivedOf(job),
      ]);
      const { cancellation } = await cancelInvoice(key, reason, {
        by: personAuthor(ctx),
        issuer,
        prefix: numberPrefix,
        isForJob: true,
      });
      await record(
        invoiceName(invoice),
        `storniert mit ${cancellation.number}`
      );
      if (arrived.has(invoiceId)) {
        await atOwner(job, () =>
          moveIncoming(
            { assignmentId: job._id, invoiceId },
            "cancel",
            "guest",
            ctx,
            { cancelledBy: cancellation.number! }
          )
        );
        await tellOtherSide(
          job,
          "invoiceCancelled",
          origin,
          reason,
          invoice.number!
        );
      }
      return await answerJobInvoices(job, 200, cancellation._id);
    }
    return badRequest();
  } catch (error) {
    return error instanceof GuestProblem
      ? guestFailed(error)
      : closingFailed(error);
  }
}

export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  ownOnly: true,
});
