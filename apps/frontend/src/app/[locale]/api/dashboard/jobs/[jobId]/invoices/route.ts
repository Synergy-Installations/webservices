import { NextRequest } from "next/server";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { SETTLEMENT_KINDS } from "@com.synergy/frontend-backend-dashboard/portal/settlement";
import {
  startInvoice,
  takesInvoices,
} from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { recordChanges } from "../../../_audit";
import { companyRoute } from "../../../_company";
import { guestFailed, refuseGuest } from "../../../_guests";
import { badRequest, readJsonBody } from "../../../_submitWrite";
import { answerJobInvoices, openJobInvoices } from "./_jobInvoices";

type Context = { params: { jobId: string } };

/** What the company billed for this job, the newest first. */
async function handleGet(req: NextRequest, { params }: Context) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  try {
    return await answerJobInvoices(gate.job);
  } catch (error) {
    return guestFailed(error);
  }
}

/** `{ kind: "full" | "partial" }`: a draft to work on. */
async function handlePost(req: NextRequest, { params }: Context) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const kind = isObject(body) ? body.kind : null;
  if (kind !== "full" && kind !== "partial") return badRequest();
  try {
    if (!(await takesInvoices(gate.job))) return refuseGuest("NO_SETTLEMENTS");
    const invoice = await startInvoice(gate.job, kind, gate.ctx);
    await recordChanges(
      gate.ctx,
      { entityType: "invoice", entityId: invoice._id },
      "create",
      "value",
      [{ key: SETTLEMENT_KINDS[kind], before: null, after: "Entwurf" }],
      gate.job.scope
    );
    return await answerJobInvoices(gate.job, 201, invoice._id);
  } catch (error) {
    return guestFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  ownOnly: true,
});
