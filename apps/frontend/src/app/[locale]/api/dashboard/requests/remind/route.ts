import { NextRequest } from "next/server";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { remindProjects } from "@com.synergy/frontend-backend-dashboard/requests/overviewStore";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, failed, notFound, readJsonBody } from "../../_submitWrite";
import { openOverview } from "../_overview";

export const maxDuration = 60;

/** One mail each: more at once would take too long for one click. */
const MAX_PROJECTS = 50;

/** { submitIds: [...] } */
async function handlePost(req: NextRequest) {
  const gate = await openOverview(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const ids =
    isObject(body) && Array.isArray(body.submitIds) ? body.submitIds : [];
  const submitIds = Array.from(new Set(ids.filter(isDocumentId)));
  if (!submitIds.length)
    return badRequest("Bitte mindestens ein Projekt wählen.");
  if (submitIds.length > MAX_PROJECTS) {
    return badRequest(`Bitte höchstens ${MAX_PROJECTS} Projekte auf einmal.`);
  }
  try {
    const told = await remindProjects(gate.ctx, gate.readable, submitIds);
    return told ? json({ success: true, data: told }) : notFound();
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "mail" });
