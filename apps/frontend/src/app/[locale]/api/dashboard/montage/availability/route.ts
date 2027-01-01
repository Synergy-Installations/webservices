import { NextRequest } from "next/server";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { isPowerMissing } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  findAvailableStartDates,
  earliestStart,
  loadCandidateTeams,
  parseTeamId,
  parseTeamIds,
  spanTeamCount,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import {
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
  parseFixedDays,
  parseWorkFactors,
  plannedDays,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { loadJobFields } from "@com.synergy/frontend-backend-dashboard/scheduling/jobFields";
import {
  effortOf,
  effortOptions,
  projectWork,
  type ProjectWork,
} from "@com.synergy/frontend-backend-dashboard/scheduling/projectWork";
import { splitAppointments } from "@com.synergy/frontend-backend-dashboard/scheduling/splitAppointments";
import { badRequest, forbidden } from "../../_submitWrite";
import { requireMontageViewer, json } from "../_auth";
import { bookingFailed, mayReserveFor, parseServiceKeys } from "../_bookings";
import { companyRoute } from "../../_company";

/**
 * Bookable start days for an existing Submit, for the office and for a
 * Monteur who may reserve for the own team. kWp / components are derived
 * server-side from the Submit (never trusted from the client).
 * `workFactors` and `fixedDays`: the office tries out another duration.
 * `services`: only for these services of the project, as one of several
 * appointments; `split` says which ones would go together.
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

    const [fields, existingBooking] = await Promise.all([
      loadJobFields(submit),
      getSubmitBooking(submitId),
    ]);
    const serviceKeys =
      parseServiceKeys(searchParams.get("services")) ??
      existingBooking?.serviceKeys ??
      [];
    const work = await projectWork(submit, serviceKeys);
    const { requirements } = work;
    const match = {
      // Explicit teams win; otherwise match by the Submit's components.
      teamIds,
      requirements: requirements.keys,
      preferredTeamId: parseTeamId(searchParams.get("preferredTeamId")),
    };
    const [cfg, capableTeams, { holdDays }] = await Promise.all([
      getConfig(),
      loadCandidateTeams(undefined, undefined, "capability"),
      featureConfig("bookingHold"),
    ]);

    const options = await effortOptions(work, cfg.surcharges);
    const fixedDays = searchParams.get("fixedDays");
    const effort = effortOf(work, options, {
      factors:
        parseWorkFactors(searchParams.get("workFactors")) ??
        existingBooking?.effort?.parts?.map((part: any) => part.factor),
      fixedDays:
        fixedDays === null
          ? (existingBooking?.effort?.fixedDays ?? null)
          : parseFixedDays(fixedDays),
    });
    const teamCount = spanTeamCount(match);

    return json({
      success: true,
      data: {
        fields: ctx.isMontageAdmin
          ? fields
          : omitFields(fields, ["email", "phone"]),
        // Only a plant has a size in kWp.
        isPowerMissing: work.hasPlant && isPowerMissing(fields.kWp),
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
          options: ctx.isMontageAdmin ? options : null,
          factors: effort?.parts.map((part) => part.factor) ?? [],
          fixedDays: effort?.fixedDays ?? null,
        },
        services: await serviceViews(submit, work, {
          serviceKeys,
          teams: capableTeams,
          daysOf: (part) =>
            plannedDays(fields.kWp, 1, cfg, effortOf(part, options)),
        }),
        holdDays,
        earliestStart: earliestStart(fields.components, cfg),
        leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
      },
    });
  } catch (error) {
    return bookingFailed(error);
  }
}

/**
 * What the appointment is about, and how the work could be split when no team
 * can do all of it. Null while the project has no services.
 */
async function serviceViews(
  submit: Parameters<typeof projectWork>[0],
  { parts, missing }: ProjectWork,
  {
    serviceKeys,
    teams,
    daysOf,
  }: {
    serviceKeys: readonly string[];
    teams: Parameters<typeof splitAppointments>[1];
    daysOf: (work: ProjectWork) => number;
  }
) {
  if (!parts.length) return null;
  const isPart = serviceKeys.length > 0;
  const all = isPart ? (await projectWork(submit)).parts : parts;
  const split = splitAppointments(all, teams);
  return {
    all: all.map(({ key, name }) => ({ key, name })),
    chosen: isPart ? parts.map(({ key }) => key) : [],
    missing,
    split:
      split &&
      (await Promise.all(
        split.map(async (part) => ({
          ...part,
          days: daysOf(
            await projectWork(
              submit,
              part.services.map(({ key }) => key)
            )
          ),
        }))
      )),
  };
}

export const GET = companyRoute(handleGet);
