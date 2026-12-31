import { NextRequest } from "next/server";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json, requireAdmin } from "../../../../_auth";
import { companyRoute } from "../../../../_company";
import { requireFeature } from "../../../../_features";
import { sendCompanyInvitation } from "../../../../_invitations";
import { findPerson } from "../../../../_people";
import { failed } from "../../../../_submitWrite";

/** The same invitation once more, for somebody who never signed in. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; locale?: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companies");
  if (off) return off;
  try {
    const found = await findPerson(params.id);
    if (!found) return json({ success: false, error: "Not found" }, 404);
    const { allowed } = await checkRateLimit("company-invitation", req.headers);
    if (!allowed) return json({ success: false, error: "TOO_MANY" }, 429);
    const { person, userAuthId } = found;
    const { mailSent } = await sendCompanyInvitation({
      req,
      locale: params.locale,
      ctx: gate.ctx,
      as: "colleague",
      companyName: (await companyIdentity()).name,
      user: person,
      emailAddress: person.emailAddress,
      hasAccount: !!userAuthId,
    });
    return json({ success: true, data: { mailSent } });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { ownOnly: true });
