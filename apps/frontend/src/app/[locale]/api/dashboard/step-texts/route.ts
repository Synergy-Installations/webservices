import { NextRequest } from "next/server";
import { loadStepTexts } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { json, requireUser } from "../_auth";
import { failed } from "../_submitWrite";
import { companyRoute } from "../_company";

/**
 * What the steps mean, in the words customers read. For every login: the
 * texts are written for customers and belong to no Anfrage.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  try {
    const { entries } = await loadStepTexts();
    return json({ success: true, data: { entries } });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
