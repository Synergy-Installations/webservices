import { NextRequest } from "next/server";
import { checkDomain } from "@com.synergy/frontend-backend-dashboard/companies/domainStore";
import { json } from "../../../../../_auth";
import { companyRoute } from "../../../../../_company";
import { failed } from "../../../../../_submitWrite";
import { answerAddress } from "../../../_answer";
import { openDomains, purposeNames, recordDomain } from "../../_domains";

/** „Prüfen“: are the entries there, and is the domain ready? */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openDomains(req);
  if ("error" in gate) return gate.error;
  try {
    const checked = await checkDomain(params.id);
    if (!checked) return json({ success: false, error: "Not found" }, 404);
    const { view, before, problem } = checked;
    await recordDomain(gate.ctx, params.id, view.host, "update", {
      key: "Funktioniert für",
      before: purposeNames(before),
      after: purposeNames(view.active),
    });
    return await answerAddress({ problem });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { ownOnly: true });
