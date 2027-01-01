import { NextRequest } from "next/server";
import { deleteSubmitWithBookings } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { findSample } from "@com.synergy/frontend-backend-dashboard/portal/sampleProject";
import { openSample } from "@com.synergy/frontend-backend-dashboard/tour/store";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { failed, forbidden } from "../../_submitWrite";
import { isInOffice, loadTour, openTour } from "../../_tour";

/**
 * The sample project as it was in the beginning. Which one it is, the server
 * knows: no id from outside gets here.
 */
async function handlePost(req: NextRequest) {
  const gate = await openTour(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  try {
    const { viewer } = await loadTour(ctx);
    if (!isInOffice(viewer)) return forbidden();
    const sampleId = await findSample();
    if (sampleId) await deleteSubmitWithBookings(sampleId);
    await openSample(ctx);
    return json({ success: true, data: await loadTour(ctx) });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);
