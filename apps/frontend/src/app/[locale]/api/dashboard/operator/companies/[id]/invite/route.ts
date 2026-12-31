import { NextRequest } from "next/server";
import {
  companyAdmins,
  originOf,
} from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json, requireUser } from "../../../../_auth";
import { operatorRoute } from "../../../../_company";
import { sendCompanyInvitation } from "../../../../_invitations";
import { failed, readJsonBody } from "../../../../_submitWrite";
import { notFound } from "../_company";

/** The invitation once more, to an admin of the company: `{ adminId }`. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; locale?: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const adminId = readText(isObject(body) ? body.adminId : null);
  try {
    const company = await findCompany(params.id);
    const admin = company
      ? (await companyAdmins(params.id)).find(({ id }) => id === adminId)
      : null;
    if (!company || !admin) return notFound();
    const { allowed } = await checkRateLimit("company-invitation", req.headers);
    if (!allowed) return json({ success: false, error: "TOO_MANY" }, 429);
    const { mailSent } = await sendCompanyInvitation({
      req,
      locale: params.locale,
      ctx: gate.ctx,
      companyName: company.name,
      origin: await originOf(company.id, req.nextUrl.origin),
      user: { _id: admin.id, firstName: admin.name },
      emailAddress: admin.emailAddress,
      hasAccount: admin.hasAccount,
    });
    return json({ success: true, data: { mailSent } });
  } catch (error) {
    return failed(error);
  }
}

export const POST = operatorRoute(handlePost);
