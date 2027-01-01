import { NextRequest } from "next/server";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  changeTour,
  readTourAction,
  type TourAction,
} from "@com.synergy/frontend-backend-dashboard/tour/state";
import {
  openSample,
  ownTour,
  saveOwnTour,
} from "@com.synergy/frontend-backend-dashboard/tour/store";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { badRequest, failed, readJsonBody } from "../_submitWrite";
import { isInOffice, loadTour, openTour } from "../_tour";

/** The tour of the person who asks, and nobody else’s. */
async function handleGet(req: NextRequest) {
  const gate = await openTour(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await loadTour(gate.ctx) });
  } catch (error) {
    return failed(error);
  }
}

/** Something begins or goes on: the sample project has to be there. */
const NEEDS_SAMPLE: readonly TourAction["do"][] = [
  "start",
  "resume",
  "chapter",
];

/** `{ do: "start" | "next" | … }`, see tour/state.ts. */
async function handlePatch(req: NextRequest) {
  const gate = await openTour(req);
  if ("error" in gate) return gate.error;
  const action = readTourAction(await readJsonBody(req));
  if (!action) return badRequest();
  const { ctx } = gate;
  try {
    const before = await loadTour(ctx);
    if (NEEDS_SAMPLE.includes(action.do) && isInOffice(before.viewer)) {
      await openSample(ctx);
    }
    const state = changeTour(
      before.state,
      action,
      before.chapters,
      todayInVienna()
    );
    await saveOwnTour(ctx.dbUserId, state, action.do === "start");
    return json({
      success: true,
      data: await loadTour(ctx, await ownTour(ctx.dbUserId)),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PATCH = companyRoute(handlePatch);
