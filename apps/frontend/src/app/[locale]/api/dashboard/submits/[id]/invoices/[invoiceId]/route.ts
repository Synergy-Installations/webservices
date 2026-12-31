import { NextRequest } from "next/server";
import {
  openDeductions,
  parseInvoiceContent,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  deleteInvoiceDraft,
  findInvoice,
  invoicesOfSubmit,
  saveInvoiceDraft,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { badRequest, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../partners/_prices";
import { closingFailed } from "../../closing/_closing";
import { answerWithInvoices, openInvoices, recordInvoice } from "../_invoices";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; invoiceId: string } };

/** { revision, content }: saves a draft. */
async function handlePut(req: NextRequest, { params }: Params) {
  const { id: submitId, invoiceId } = params;
  const gate = await openInvoices(req, submitId, "write", invoiceId);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.revision !== "number") return badRequest();
  try {
    const key = { submitId, invoiceId };
    const [before, all] = await Promise.all([
      findInvoice(key),
      invoicesOfSubmit(submitId),
    ]);
    const parsed = parseInvoiceContent(body.content, {
      kind: before.content.kind,
      deductible: openDeductions(all),
    });
    if ("errors" in parsed) return refuse(parsed.errors);
    await saveInvoiceDraft(
      key,
      body.revision,
      parsed.value,
      personAuthor(gate.ctx)
    );
    return await answerWithInvoices(gate, { openId: invoiceId });
  } catch (error) {
    return closingFailed(error);
  }
}

/** Only a draft: what has a number is cancelled, never deleted. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const { id: submitId, invoiceId } = params;
  const gate = await openInvoices(req, submitId, "write", invoiceId);
  if ("error" in gate) return gate.error;
  try {
    const invoice = await deleteInvoiceDraft({ submitId, invoiceId });
    await recordInvoice(
      gate.ctx,
      invoice,
      "delete",
      "Rechnung",
      "Entwurf",
      null
    );
    return await answerWithInvoices(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
