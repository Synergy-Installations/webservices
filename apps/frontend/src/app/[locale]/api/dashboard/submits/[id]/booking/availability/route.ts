import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { canBookSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import {
  extractWorkFacts,
} from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  extractRequirements,
  teamsForRequirements,
  uncoverableRequirements,
} from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import {
  earliestStart,
  findAvailableStartDates,
  loadCandidateTeams,
  parseTeamId,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import { leadTimeWeeks } from "@com.synergy/frontend-backend-dashboard/montageRules";
import { getConfig } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { loadJobFields } from "@com.synergy/frontend-backend-dashboard/scheduling/jobFields";
import {
  durationOptions,
  durationParts,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { requireUser, getClerkEmailAddresses, json } from "../../../../_auth";
import { requireFeature } from "../../../../_features";
import { projectRoute } from "../../../../_company";

/**
 * Bookable start days for the customer's own Submit (dashboard self-booking).
 * Everything is derived from the saved Submit; `teamId` is the optional
 * preferred Montageteam. Also lists the teams that can do part of the job.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const submit = await Submit.findById(params.id).lean<any>();
  if (!submit) return json({ success: false, error: "Not found" }, 404);

  const allowed = await canBookSubmit(ctx, submit, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  if (!allowed) return json({ success: false, error: "Forbidden" }, 403);
  const off = ctx.isMontageAdmin
    ? null
    : await requireFeature("customerSelfBooking");
  if (off) return off;

  const preferredTeamId = parseTeamId(
    new URL(req.url).searchParams.get("teamId")
  );
  const fields = await loadJobFields(submit);
  const requirements = extractRequirements(submit.data);
  const cfg = await getConfig();

  const [slots, capableTeams] = await Promise.all([
    findAvailableStartDates({
      kWp: fields.kWp,
      components: fields.components,
      requirements: requirements.keys,
      preferredTeamId,
      movingSubmitId: params.id,
      effort: (await isFeatureOn("complexityDuration"))
        ? {
            parts: durationParts(
              durationOptions(extractWorkFacts(submit), cfg.surcharges)
            ),
            fixedDays: null,
          }
        : null,
    }),
    loadCandidateTeams(undefined, undefined, "capability"),
  ]);

  const teams = teamsForRequirements(capableTeams, requirements.keys);

  return json({
    success: true,
    data: {
      slots,
      teams,
      requirements,
      uncoverable: uncoverableRequirements(requirements.keys, capableTeams),
      earliestStart: earliestStart(fields.components, cfg),
      leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
    },
  });
}

export const GET = projectRoute(handleGet);
