import { NextRequest } from "next/server";
import { INVOICE_LIMITS } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  cancelInvoice,
  releaseInvoice,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { badRequest, readJsonBody } from "../../../../../_submitWrite";
import { closingFailed } from "../../../closing/_closing";
import {
  answerWithInvoices,
  openInvoices,
  recordInvoiceRelease,
} from "../../_invoices";
import { projectRoute } from "../../../../../_company";

/**
 * { action: "release", revision } gives the invoice its number;
 * { action: "cancel", reason } takes it back with a Stornorechnung. Both
 * send nothing to anybody.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  const { id: submitId, invoiceId } = params;
  const gate = await openInvoices(req, submitId, "release", invoiceId);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  try {
    const [issuer, { numberPrefix }, needsSecondPerson] = await Promise.all([
      loadCompany(),
      featureConfig("invoiceDrafts"),
      isFeatureOn("releaseSecondPerson"),
    ]);
    const key = { submitId, invoiceId };
    const options = {
      by: personAuthor(ctx),
      issuer,
      prefix: numberPrefix,
    };
    if (body.action === "release" && typeof body.revision === "number") {
      const { before, invoice } = await releaseInvoice(key, body.revision, {
        ...options,
        needsSecondPerson,
      });
      await recordInvoiceRelease(ctx, invoice, before.release);
      await emitEvent("invoiceReleased", {
        submitId,
        byUserId: ctx.dbUserId,
        invoiceId,
      });
      return await answerWithInvoices(gate, { openId: invoiceId });
    }
    if (body.action === "cancel") {
      const reason = readText(body.reason).slice(0, INVOICE_LIMITS.reason);
      if (!reason) return badRequest("Bitte den Grund dazuschreiben.");
      const { before, invoice, cancellation } = await cancelInvoice(
        key,
        reason,
        options
      );
      await recordInvoiceRelease(ctx, invoice, before.release);
      await recordInvoiceRelease(ctx, cancellation, null);
      return await answerWithInvoices(gate, { openId: cancellation._id });
    }
    return badRequest();
  } catch (error) {
    return closingFailed(error);
  }
}

export const POST = projectRoute(handlePost);
