import { NextRequest } from "next/server";
import {
  type AccessContext,
  canRelease,
  canSeePrices,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import IncomingInvoice from "@com.synergy/frontend-backend-dashboard/models/incomingInvoice";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  listIncoming,
  type StoredIncoming,
} from "@com.synergy/frontend-backend-dashboard/portal/settlementStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { json, requireUser } from "../_auth";
import { forbidden, notFound } from "../_submitWrite";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/**
 * For the office, and only for who may see prices. What arrived stays there
 * when the function is switched off.
 */
export async function openIncoming(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  if (!canSeePrices(gate.ctx)) {
    return {
      error: forbidden("Zum Ansehen fehlt das Recht „Angebote und Preise“."),
    };
  }
  if (
    !(await isFeatureOn("settlements")) &&
    !(await IncomingInvoice.exists({}))
  ) {
    return { error: notFound() };
  }
  return gate;
}

export async function answerIncoming(ctx: AccessContext): Promise<Response> {
  const entries = await listIncoming();
  const submits = await Submit.find(
    { _id: { $in: entries.map(({ submitId }) => submitId) } },
    SUBMIT_HEADING_FIELDS
  ).lean<{ _id: unknown }[]>();
  const titles = new Map(
    submits.map((submit) => [
      String(submit._id),
      submitHeading(submit as never),
    ])
  );
  return json({
    success: true,
    data: {
      invoices: entries.map((entry) => viewOf(entry, titles)),
      mayRelease: canRelease(ctx),
    },
  });
}

const viewOf = (entry: StoredIncoming, titles: Map<string, string>) => ({
  id: String(entry._id),
  submitId: String(entry.submitId),
  project: titles.get(String(entry.submitId)) ?? say("Projekt"),
  company: entry.issuer?.name ?? "",
  number: entry.number,
  issuedOn: entry.issuedOn,
  dueOn: entry.dueOn,
  content: entry.content,
  issuer: entry.issuer,
  state: entry.state,
  // Not who wrote it: the companies talk to each other.
  notes: entry.notes.map(({ side, text, at }) => ({
    side,
    text,
    at: new Date(at).toISOString(),
  })),
  paidOn: entry.paidOn,
  cancelledBy: entry.cancelledBy,
});
export type IncomingView = ReturnType<typeof viewOf>;
