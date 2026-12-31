import { NextRequest } from "next/server";
import { canCreateProjects } from "@com.synergy/frontend-backend-dashboard/access";
import { ClaudeError } from "@com.synergy/frontend-backend-dashboard/ai/askClaude";
import { NO_CREATE_RIGHT } from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { parseMessageInput } from "@com.synergy/frontend-backend-dashboard/messageDraft";
import { readMessageDraft } from "@com.synergy/frontend-backend-dashboard/readMessageDraft";
import { json, requireUser } from "../../../_auth";
import { requireFeature } from "../../../_features";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../_submitWrite";
import { companyRoute } from "../../../_company";

export const maxDuration = 60;

/**
 * „Nachricht einfügen“ in „Neue Anfrage“: Claude reads the pasted text
 * ({ text }) and the answer holds values for the form (MessageDraft). For
 * the same people who may enter an Anfrage. Saves nothing: that is what
 * POST …/submits/manual does, after the office has checked the form.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!canCreateProjects(gate.ctx)) return forbidden(NO_CREATE_RIGHT);
  const off = await requireFeature("messagePasteDraft");
  if (off) return off;

  const input = parseMessageInput(await readJsonBody(req));
  if ("error" in input) return badRequest(input.error);

  try {
    return json({ success: true, data: await readMessageDraft(input.text) });
  } catch (error) {
    if (!(error instanceof ClaudeError)) return failed(error);
    console.error("MESSAGE_DRAFT_FAILED", error.reason, error.detail);
    return json({ success: false, error: error.message }, error.status);
  }
}

export const POST = companyRoute(handlePost, { costs: "ai" });
