import { NextRequest } from "next/server";
import { sortAnswers } from "@com.synergy/frontend-backend-dashboard/forms/answers";
import { questionsOf } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { freeDates } from "@com.synergy/frontend-backend-dashboard/forms/montageDates";
import { buildSubmitData } from "@com.synergy/frontend-backend-dashboard/forms/submitData";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";
import { openVisit, refuseForm } from "../../../_ownForm";

type Params = { params: { slug: string } };

/** Free days for the answers so far: { visit, answers }. */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openVisit(req, params.slug);
  if ("error" in opened) return opened.error;
  const { form, body, rules, words } = opened;
  if (!questionsOf(form.definition).some(({ kind }) => kind === "montage")) {
    return refuseForm("Not available", 404);
  }
  const { allowed } = await checkRateLimit("own-form-look-up", req.headers);
  if (!allowed) return refuseForm(words("tooMany"), 429);
  try {
    const data = buildSubmitData(
      form.definition,
      sortAnswers(form.definition, body.answers, rules)
    );
    return json({ success: true, data: await freeDates(data, form) });
  } catch (error) {
    console.error("OWN_FORM_DATES_FAILED", error);
    return refuseForm(words("montageNone"), 500);
  }
}

export const POST = formRoute(handlePost);
