import { NextRequest } from "next/server";
import { parseHelpText } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  answerRequest,
  helpInbox,
} from "@com.synergy/frontend-backend-dashboard/companies/helpStore";
import { json, requireUser } from "../../../_auth";
import { operatorRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { failed, notFound, readJsonBody } from "../../../_submitWrite";

/** Answers a question (`{ text }`), or it is done (`{ isDone: true }`). */
async function handlePut(
  req: NextRequest,
  { params }: { params: { requestId: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("helpRequests");
  if (off) return off;
  const body = (await readJsonBody(req)) as { isDone?: unknown } | null;
  const parsed =
    body?.isDone === true ? { isDone: true as const } : parseHelpText(body);
  if ("error" in parsed) {
    return json({ success: false, error: parsed.error }, 400);
  }
  try {
    const answered = await answerRequest(
      params.requestId,
      gate.ctx.dbUserId,
      parsed,
      req.nextUrl.origin
    );
    if (!answered) return notFound();
    return json({ success: true, data: await helpInbox(gate.ctx.dbUserId) });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = operatorRoute(handlePut);
