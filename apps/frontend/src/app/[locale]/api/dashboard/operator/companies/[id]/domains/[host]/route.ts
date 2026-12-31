import { NextRequest } from "next/server";
import { releaseDomain } from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../../../../../_audit";
import { json, requireUser } from "../../../../../_auth";
import { operatorRoute } from "../../../../../_company";
import { failed } from "../../../../../_submitWrite";
import { answerCompany, notFound } from "../../_company";

/** Takes a domain away from a company, for whoever it really belongs to. */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string; host: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  try {
    const company = isOperatorId(params.id)
      ? null
      : await findCompany(params.id);
    if (!company) return notFound();
    const released = await releaseDomain(company.id, params.host);
    if (!released) return notFound();
    if ("error" in released) {
      return json({ success: false, error: released.error }, 409);
    }
    await recordChanges(
      gate.ctx,
      { entityType: "companyAddress", entityId: company.id },
      "delete",
      "value",
      [{ key: "Eigene Adresse", before: released.host, after: null }],
      company.name
    );
    return await answerCompany(company.id);
  } catch (error) {
    return failed(error);
  }
}

export const DELETE = operatorRoute(handleDelete);
