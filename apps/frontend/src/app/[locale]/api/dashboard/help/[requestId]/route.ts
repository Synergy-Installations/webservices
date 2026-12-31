import { NextRequest } from "next/server";
import { parseHelpText } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  continueRequest,
  tellOperatorOffice,
} from "@com.synergy/frontend-backend-dashboard/companies/helpStore";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { failed, notFound, readJsonBody } from "../../_submitWrite";
import { answerRequests, requireAsking } from "../_help";

/** Writes more to a question (`{ text }`), or it is done (`{ isDone: true }`). */
async function handlePut(
  req: NextRequest,
  { params }: { params: { requestId: string } }
) {
  const gate = await requireAsking(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const body = (await readJsonBody(req)) as { isDone?: unknown } | null;
  const isDone = body?.isDone === true;
  const parsed = isDone ? null : parseHelpText(body);
  if (parsed && "error" in parsed) {
    return json({ success: false, error: parsed.error }, 400);
  }
  if (parsed && !(await checkRateLimit("help-request", req.headers)).allowed) {
    return json(
      {
        success: false,
        error: "Das waren viele Fragen auf einmal. Bitte später weiter.",
      },
      429
    );
  }
  try {
    const saved = await continueRequest(
      params.requestId,
      ctx.dbUserId,
      ctx.isAdmin,
      parsed ?? { isDone: true }
    );
    if (!saved) return notFound();
    if (parsed) {
      const company = await findCompany(currentCompanyId());
      await tellOperatorOffice(
        { company: company?.name ?? "", text: parsed.text },
        req.nextUrl.origin
      );
    }
    return await answerRequests(ctx);
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
