import { NextRequest } from "next/server";
import IncomingInvoice from "@com.synergy/frontend-backend-dashboard/models/incomingInvoice";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  paperOf,
  type StoredIncoming,
} from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { companyRoute } from "../../../_company";
import { sendInvoicePaper } from "../../../_invoicePaper";
import { notFound } from "../../../_submitWrite";
import { closingFailed } from "../../../submits/[id]/closing/_closing";
import { openIncoming } from "../../_incoming";

export const maxDuration = 60;

/** The invoice as it arrived, on the paper of the company that wrote it. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { incomingId: string } }
) {
  const gate = await openIncoming(req);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.incomingId)) return notFound();
  try {
    const entry = await IncomingInvoice.findById(
      params.incomingId
    ).lean<StoredIncoming>();
    if (!entry) return notFound();
    return await runAsCompany(entry.guestCompanyId, () =>
      sendInvoicePaper(paperOf(entry), req.nextUrl.origin)
    );
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "pdf" });
