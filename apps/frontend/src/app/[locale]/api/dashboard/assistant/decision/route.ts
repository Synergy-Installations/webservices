import type { NextRequest } from "next/server";
import { decideProposal } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { readDecision } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { json } from "../../_auth";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { openAssistant } from "../_open";
import { assistantRoute } from "../../_company";

/**
 * What the person decided about a card. Changes nothing else: the browser
 * then calls the route of the card with their login.
 */
async function handlePost(req: NextRequest) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  const decision = readDecision(await readJsonBody(req));
  if (!decision) return badRequest();
  try {
    return json({
      success: true,
      data: await decideProposal(gate.place, decision),
    });
  } catch (error) {
    return failed(error);
  }
}

export const POST = assistantRoute(handlePost);
