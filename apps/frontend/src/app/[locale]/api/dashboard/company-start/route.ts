import { NextRequest } from "next/server";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  findSample,
  makeSample,
} from "@com.synergy/frontend-backend-dashboard/portal/sampleProject";
import {
  loadStart,
  setStartDismissed,
} from "@com.synergy/frontend-backend-dashboard/portal/startList";
import { deleteSubmitWithBookings } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { json, requireAdmin } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, readJsonBody } from "../_submitWrite";

const notFound = () => json({ success: false, error: "Not found" }, 404);

/**
 * The sample project goes again wherever it can be: „Rundgang“ has one too,
 * also at the operator.
 */
async function openSample(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate || (await isFeatureOn("tour"))) return gate;
  return open(req);
}

/** Admins of a company other than the operator. */
async function open(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("companySignUp");
  if (off) return { error: off };
  if (gate.ctx.company.kind === "operator") return { error: notFound() };
  return gate;
}

const answer = async () => json({ success: true, data: await loadStart() });

/** „So geht’s los“: what is done, and the sample project. */
async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** `{ dismissed: true }`: the list goes away, for the whole company. */
async function handlePatch(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.dismissed !== "boolean") {
    return json({ success: false, error: "Bad request" }, 400);
  }
  try {
    await setStartDismissed(body.dismissed);
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** Creates the sample project, unless it is there. */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    await makeSample(gate.ctx);
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** Removes the sample project with everything in it. */
async function handleDelete(req: NextRequest) {
  const gate = await openSample(req);
  if ("error" in gate) return gate.error;
  try {
    const sampleId = await findSample();
    if (sampleId) await deleteSubmitWithBookings(sampleId);
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PATCH = companyRoute(handlePatch);
export const POST = companyRoute(handlePost);
export const DELETE = companyRoute(handleDelete);
