import { NextRequest } from "next/server";
import { retireForm } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { refuseWithoutRoom } from "../../../_limits";
import { openForm, recordForm, toDetails } from "../../../_questionnaires";
import {
  badRequest,
  failed,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";

type Params = { params: { id: string } };

/** Takes it off, or puts it back as it was: { isRetired }. */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const body = (await readJsonBody(req)) as { isRetired?: unknown } | null;
    if (typeof body?.isRetired !== "boolean") return badRequest();
    const { isRetired } = body;
    if (!isRetired && gate.form.isRetired) {
      const full = await refuseWithoutRoom("questionnaires");
      if (full) return full;
    }
    const form = await retireForm(params.id, isRetired);
    if (!form) return notFound();
    await recordForm(gate.ctx, form, "update", [
      {
        key: "Stillgelegt",
        before: !!gate.form.isRetired,
        after: isRetired,
      },
    ]);
    return json({ success: true, data: toDetails(form) });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);
