import { NextRequest } from "next/server";
import { canRelease } from "@com.synergy/frontend-backend-dashboard/access";
import GuestAssignment from "@com.synergy/frontend-backend-dashboard/models/guestAssignment";
import {
  isDayKey,
  isDocumentId,
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { StoredAssignment } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  type GuestNews,
  tellOtherSide,
} from "@com.synergy/frontend-backend-dashboard/portal/guestMails";
import { parseNote } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { moveIncoming } from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import { companyRoute } from "../../_company";
import { guestFailed } from "../../_guests";
import {
  badRequest,
  forbidden,
  notFound,
  readJsonBody,
} from "../../_submitWrite";
import { refuse } from "../../settings/_settings";
import { answerIncoming, openIncoming } from "../_incoming";

const NEWS = {
  ask: "invoiceAsked",
  approve: "invoiceApproved",
  pay: "invoicePaid",
} as const satisfies Record<string, GuestNews>;

/**
 * `{ action: "ask", text }`, `{ action: "approve" }` or
 * `{ action: "pay", paidOn }`. Nothing is paid here: it only says so.
 */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { incomingId: string } }
) {
  const gate = await openIncoming(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isDocumentId(params.incomingId)) return notFound();
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const { action } = body;
  if (action !== "ask" && action !== "approve" && action !== "pay") {
    return badRequest();
  }
  if (action !== "ask" && !canRelease(ctx)) {
    return forbidden(
      "Dafür fehlt das Recht „Angebote, Rechnungen und Unterlagen freigeben“."
    );
  }
  const more: { text?: string; paidOn?: string } = {};
  if (action === "ask") {
    const note = parseNote(body.text);
    if ("error" in note) return refuse({ text: note.error });
    more.text = note.value;
  }
  if (action === "pay") {
    if (!isDayKey(body.paidOn) || body.paidOn > todayInVienna()) {
      return refuse({ paidOn: "Bitte den Tag der Zahlung wählen." });
    }
    more.paidOn = body.paidOn;
  }
  try {
    const entry = await moveIncoming(
      { _id: params.incomingId },
      action,
      "owner",
      ctx,
      more
    );
    const job = await GuestAssignment.findById(
      entry.assignmentId
    ).lean<StoredAssignment>();
    if (job) {
      await tellOtherSide(
        job,
        NEWS[action],
        req.nextUrl.origin,
        more.text,
        entry.number
      );
    }
    return await answerIncoming(ctx);
  } catch (error) {
    return guestFailed(error);
  }
}

export const PATCH = companyRoute(handlePatch);
