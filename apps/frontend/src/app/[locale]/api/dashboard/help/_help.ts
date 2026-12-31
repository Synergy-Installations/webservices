import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { ownRequests } from "@com.synergy/frontend-backend-dashboard/companies/helpStore";
import { runningSupport } from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { notFound } from "../_submitWrite";

/**
 * „Frage an SYNERGIE“ is for the people of the other companies: whoever
 * works at SYNERGIE asks in the office, and customers ask the company that
 * works for them.
 */
export async function requireAsking(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("helpRequests");
  if (off) return { error: off };
  const { ctx } = gate;
  if (ctx.isOperator || ctx.role === "customer") return { error: notFound() };
  return { ctx };
}

/** What the page „Frage an SYNERGIE“ shows, also after every change. */
export async function answerRequests(ctx: AccessContext, status = 200) {
  const { isAdmin } = ctx;
  const [requests, canLetIn, support] = await Promise.all([
    ownRequests(ctx.dbUserId, isAdmin),
    isAdmin ? isFeatureOn("supportAccess") : false,
    // Whether SYNERGIE is let in is a matter of the admins.
    isAdmin ? runningSupport() : null,
  ]);
  return json(
    {
      success: true,
      data: { requests, canLetIn: canLetIn && !support, support },
    },
    status
  );
}
