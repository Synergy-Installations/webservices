import { NextRequest } from "next/server";
import {
  canManageOffers,
  canReadSubmit,
  canRelease,
  canSeePrices,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { MaterialRequest } from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import { RequestError } from "@com.synergy/frontend-backend-dashboard/material/materialRequestStore";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  Release,
  releaseChange,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { requireFeature } from "../../../_features";
import {
  failed,
  forbidden,
  openSubmitForWrite,
  SubmitWriteGate,
} from "../../../_submitWrite";

type RequestRight = "read" | "write" | "release";

const RIGHTS: Record<RequestRight, (ctx: AccessContext) => boolean> = {
  read: canSeePrices,
  write: canManageOffers,
  release: canRelease,
};

/** Only the office, and only in Anfragen they may read. */
export async function openRequests(
  req: NextRequest,
  submitId: string,
  right: RequestRight,
  requestId?: string
): Promise<{ gate: SubmitWriteGate } | { error: Response }> {
  const gate = await openSubmitForWrite(
    req,
    submitId,
    requestId === undefined ? [] : [requestId]
  );
  if ("error" in gate) return gate;
  const { ctx, submit, getEmailAddresses } = gate;
  if (
    !RIGHTS[right](ctx) ||
    !(await canReadSubmit(ctx, submit, getEmailAddresses))
  ) {
    return { error: forbidden() };
  }
  const off = await requireFeature("materialRequests");
  return off ? { error: off } : { gate };
}

export const requestFailed = (error: unknown): Response =>
  error instanceof RequestError
    ? json({ success: false, error: error.message }, error.status)
    : failed(error);

/** Name and address of the customer; neither goes to a dealer by itself. */
export async function customerOf(
  submitId: string
): Promise<{ name: string; address: string; place: string }> {
  const submit = await Submit.findById(
    submitId,
    "title data manual emailAddress"
  ).lean();
  const { customerName, address } = extractSubmitFields(submit);
  const place =
    address
      .split(/\r?\n|,/)
      .map((part) => part.trim())
      .find((part) => /^\d{4,5}\s+\S/.test(part)) ?? "";
  return { name: customerName, address, place };
}

export const recordRequest = (
  ctx: AccessContext,
  request: MaterialRequest,
  before: Release | null
) =>
  recordChanges(
    ctx,
    {
      entityType: "partner",
      entityId: request.partnerId,
      submitId: request.submitId,
    },
    "update",
    "release",
    [releaseChange(before, request.release)],
    `Preisanfrage an ${request.partnerName}`
  );
