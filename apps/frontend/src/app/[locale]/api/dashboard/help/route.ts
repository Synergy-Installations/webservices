import { NextRequest } from "next/server";
import { parseHelpRequest } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  askOperator,
  tellOperatorOffice,
} from "@com.synergy/frontend-backend-dashboard/companies/helpStore";
import {
  parseSupportGrant,
  type SupportLevel,
} from "@com.synergy/frontend-backend-dashboard/companies/supportRules";
import { runningSupport } from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, forbidden, readJsonBody } from "../_submitWrite";
import { letSupportIn } from "../settings/support/_support";
import { answerRequests, requireAsking } from "./_help";

/** The own questions to SYNERGIE; admins see all of their company. */
async function handleGet(req: NextRequest) {
  const gate = await requireAsking(req);
  if ("error" in gate) return gate.error;
  try {
    return await answerRequests(gate.ctx);
  } catch (error) {
    return failed(error);
  }
}

/**
 * Asks SYNERGIE: `{ text, page, problem, support? }`. Page and error code
 * stand in the form, so that people see what goes along. `support`, only for
 * admins, lets SYNERGIE in at the same time (as in the settings).
 */
async function handlePost(req: NextRequest) {
  const gate = await requireAsking(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = (await readJsonBody(req)) as { support?: unknown } | null;
  const parsed = parseHelpRequest(body);
  if ("error" in parsed) {
    return json({ success: false, error: parsed.error }, 400);
  }
  let grant: { level: SupportLevel; until: Date } | null = null;
  if (body?.support) {
    if (!ctx.isAdmin) return forbidden();
    const off = await requireFeature("supportAccess");
    if (off) return off;
    const support = parseSupportGrant(body.support, new Date());
    if ("error" in support) {
      return json({ success: false, error: support.error }, 400);
    }
    grant = support.value;
  }
  const { allowed } = await checkRateLimit("help-request", req.headers);
  if (!allowed) {
    return json(
      {
        success: false,
        error: "Das waren viele Fragen auf einmal. Bitte später weiter.",
      },
      429
    );
  }
  try {
    await askOperator(ctx.dbUserId, parsed.value);
    if (grant && !(await runningSupport())) await letSupportIn(ctx, grant);
    const company = await findCompany(currentCompanyId());
    await tellOperatorOffice(
      { company: company?.name ?? "", text: parsed.value.text },
      req.nextUrl.origin
    );
    return await answerRequests(ctx, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet, { inClosed: true });
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
