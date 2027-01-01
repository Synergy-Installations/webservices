import { NextRequest } from "next/server";
import { missingFor } from "@com.synergy/frontend-backend-dashboard/requests/missing";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import { openRequestsToManage, requestFailed } from "../../../../_requests";
import { notFound } from "../../../../_submitWrite";

/** What the services of the project need and nobody has asked for yet. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openRequestsToManage(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const suggestions = await missingFor(gate.submitId);
    return suggestions
      ? json({ success: true, data: { suggestions } })
      : notFound();
  } catch (error) {
    return requestFailed(error);
  }
}

export const GET = projectRoute(handleGet);
