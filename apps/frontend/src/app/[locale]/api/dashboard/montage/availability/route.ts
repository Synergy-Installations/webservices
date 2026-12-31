import { NextRequest } from "next/server";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  extractWorkFacts,
  isPowerMissing,
} from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  findAvailableStartDates,
  earliestStart,
  loadCandidateTeams,
  parseTeamId,
  parseTeamIds,
  spanTeamCount,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import {
  extractRequirements,
  teamsForRequirements,
  uncoverableRequirements,
} from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { leadTimeWeeks } from "@com.synergy/frontend-backend-dashboard/montageRules";
import { getConfig } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { getSubmitBooking } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isDocumentId,
  omitFields,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  describePlannedDays,
  durationOptions,
  durationParts,
  parseFixedDays,
  parseWorkFactors,
  plannedDays,
  WorkEffort,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { loadJobFields } from "@com.synergy/frontend-backend-dashboard/scheduling/jobFields";
import { badRequest, forbidden } from "../../_submitWrite";
import { requireMontageViewer, json } from "../_auth";
import { bookingFailed, mayReserveFor } from "../_bookings";
import { companyRoute } from "../../_company";

/**
 * Bookable start days for an existing Submit, for the office and for a
 * Monteur who may reserve for the own team. kWp / components are derived
 * server-side from the Submit (never trusted from the client).
 * `workFactors` and `fixedDays`: the office tries out another duration.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const { searchParams } = new URL(req.url);
  const submitId = searchParams.get("submitId");
  if (!isDocumentId(submitId)) return badRequest("submitId required");
  if (
    !ctx.isMontageAdmin &&
    !(
      (await isFeatureOn("bookingHold")) && (await mayReserveFor(ctx, submitId))
    )
  ) {
    return forbidden();
  }

  try {
    const teamIds = ctx.isMontageAdmin
      ? parseTeamIds(searchParams.get("teamIds"))
      : [ctx.montageTeamId as string];
    const submit = await Submit.findById(submitId).lean<any>();
    if (!submit) throw new Error("SUBMIT_NOT_FOUND");

    const fields = await loadJobFields(submit);
    const requirements = extractRequirements(submit.data);
    const match = {
      // Explicit teams win; otherwise match by the Submit's components.
      teamIds,
      requirements: requirements.keys,
      preferredTeamId: parseTeamId(searchParams.get("preferredTeamId")),
    };
    const [cfg, existingBooking, capableTeams, byEffort, { holdDays }] =
      await Promise.all([
        getConfig(),
        getSubmitBooking(submitId),
        loadCandidateTeams(undefined, undefined, "capability"),
        isFeatureOn("complexityDuration"),
        featureConfig("bookingHold"),
      ]);

    const options = byEffort
      ? durationOptions(extractWorkFacts(submit), cfg.surcharges)
      : [];
    const fixedDays = searchParams.get("fixedDays");
    const effort: WorkEffort | null = byEffort
      ? {
          parts: durationParts(
            options,
            parseWorkFactors(searchParams.get("workFactors")) ??
              existingBooking?.effort?.parts?.map((part: any) => part.factor)
          ),
          fixedDays:
            fixedDays === null
              ? (existingBooking?.effort?.fixedDays ?? null)
              : parseFixedDays(fixedDays),
        }
      : null;
    const teamCount = spanTeamCount(match);

    return json({
      success: true,
      data: {
        fields: ctx.isMontageAdmin
          ? fields
          : omitFields(fields, ["email", "phone"]),
        isPowerMissing: isPowerMissing(fields.kWp),
        teamCount: teamIds?.length ?? null,
        requirements,
        uncoverable: uncoverableRequirements(requirements.keys, capableTeams),
        capableTeams: teamsForRequirements(capableTeams, requirements.keys),
        slots: await findAvailableStartDates({
          kWp: fields.kWp,
          components: fields.components,
          ...match,
          effort,
          movingSubmitId: submitId,
        }),
        existingBooking,
        duration: {
          days: plannedDays(fields.kWp, teamCount, cfg, effort),
          lines: describePlannedDays(fields.kWp, teamCount, cfg, effort),
          // Null while „Dauer nach Aufwand“ is off: nothing to choose.
          options: byEffort && ctx.isMontageAdmin ? options : null,
          factors: effort?.parts.map((part) => part.factor) ?? [],
          fixedDays: effort?.fixedDays ?? null,
        },
        holdDays,
        earliestStart: earliestStart(fields.components, cfg),
        leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
      },
    });
  } catch (error) {
    return bookingFailed(error);
  }
}

export const GET = companyRoute(handleGet);
