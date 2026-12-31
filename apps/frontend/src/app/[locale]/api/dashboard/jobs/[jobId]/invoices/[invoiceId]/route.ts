import { NextRequest } from "next/server";
import {
  openDeductions,
  parseInvoiceContent,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  deleteInvoiceDraft,
  findInvoice,
  saveInvoiceDraft,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { invoicesOfJob } from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { companyRoute } from "../../../../_company";
import { badRequest, notFound, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../partners/_prices";
import { closingFailed } from "../../../../submits/[id]/closing/_closing";
import { answerJobInvoices, openJobInvoices } from "../_jobInvoices";

type Context = { params: { jobId: string; invoiceId: string } };

/** `{ revision, content }`: saves the draft. */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.invoiceId)) return notFound();
  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.revision !== "number") return badRequest();
  const key = { submitId: String(gate.job._id), invoiceId: params.invoiceId };
  try {
    const [before, all] = await Promise.all([
      findInvoice(key),
      invoicesOfJob(gate.job),
    ]);
    const parsed = parseInvoiceContent(body.content, {
      kind: before.content.kind,
      deductible: openDeductions(
        all.filter(({ _id }) => _id !== params.invoiceId)
      ),
    });
    if ("errors" in parsed) return refuse(parsed.errors);
    await saveInvoiceDraft(
      key,
      body.revision,
      parsed.value,
      personAuthor(gate.ctx)
    );
    return await answerJobInvoices(gate.job, 200, params.invoiceId);
  } catch (error) {
    return closingFailed(error);
  }
}

/** Only a draft; what has a number is taken back with a Storno. */
async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.invoiceId)) return notFound();
  try {
    await deleteInvoiceDraft({
      submitId: String(gate.job._id),
      invoiceId: params.invoiceId,
    });
    return await answerJobInvoices(gate.job);
  } catch (error) {
    return closingFailed(error);
  }
}

export const PUT = companyRoute(handlePut, {
  inReadOnly: true,
  ownOnly: true,
});
export const DELETE = companyRoute(handleDelete, {
  inReadOnly: true,
  ownOnly: true,
});
