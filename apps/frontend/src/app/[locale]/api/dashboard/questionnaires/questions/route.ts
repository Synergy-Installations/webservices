import { NextRequest } from "next/server";
import { listFormQuestions } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openForms } from "../../_questionnaires";
import { failed } from "../../_submitWrite";

/** What the questionnaires ask, for the conditions in the Vorlagen. */
async function handleGet(req: NextRequest) {
  const gate = await openForms(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await listFormQuestions() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
