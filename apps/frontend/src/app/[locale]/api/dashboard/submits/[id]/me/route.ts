import { NextRequest } from "next/server";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { loadMe } from "../../../_me";
import { failed, forbidden, openSubmitForWrite } from "../../../_submitWrite";

/**
 * Like `dashboard/me`, but in the company this project belongs to. The
 * dashboard asks only if that is another one than the person works in.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, submit, getEmailAddresses } = gate;
  try {
    if (!(await canReadSubmit(ctx, submit, getEmailAddresses))) {
      return forbidden();
    }
    const me = await loadMe(ctx);
    return json({
      success: true,
      data: { ...me, companies: [me.company], mayChooseCompany: false },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
