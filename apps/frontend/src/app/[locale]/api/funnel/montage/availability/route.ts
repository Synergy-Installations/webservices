import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import {
  findAvailableStartDates,
  earliestStart,
  loadCandidateTeams,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import {
  CAPABILITY_KEY_RE,
  teamsForRequirements,
  uncoverableRequirements,
} from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { isValidObjectId } from "mongoose";
import {
  leadTimeWeeks,
  durationDaysPerTeam,
} from "@com.synergy/frontend-backend-dashboard/montageRules";
import { getConfig } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { workFromNames } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  durationOptions,
  durationParts,
  plannedDays,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { publicRoute } from "../../../dashboard/_company";

/** Items that push a job onto the longer lead time (mirrors rules.ts). */
const HEAVY_RE = /speicher|notstrom|battery|akku/i;

export const runtime = "nodejs";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/**
 * Public (unauthenticated) availability for the funnel picker. The customer is
 * querying with their own inputs; the authoritative booking re-derives kWp /
 * components from the saved Submit at confirm time, so client values here are
 * only advisory. Teams are matched by capability (`requirements` = the
 * component option uids the customer picked); `teamId` is the customer's
 * optional preferred Montageteam.
 */
async function handleGet(req: NextRequest) {
  await dbConnect();

  // Switched off, only the office plans: the questionnaire then says that we
  // get in touch with a date.
  if (!(await isFeatureOn("customerSelfBooking"))) {
    return json({
      success: true,
      data: { slots: [], teams: [], uncoverable: [] },
    });
  }

  const { searchParams } = new URL(req.url);
  const kWp = Number(searchParams.get("kWp")) || 0;
  const componentsRaw = searchParams.get("components") ?? "";
  const components = componentsRaw
    ? componentsRaw
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
    : [];

  const requirements = (searchParams.get("requirements") ?? "")
    .split(",")
    .map((r) => r.trim())
    .filter((r) => CAPABILITY_KEY_RE.test(r));
  const teamIdParam = searchParams.get("teamId");
  const preferredTeamId =
    teamIdParam && isValidObjectId(teamIdParam) ? teamIdParam : null;

  const cfg = await getConfig();
  const effort = (await isFeatureOn("complexityDuration"))
    ? {
        parts: durationParts(
          durationOptions(
            {
              roofTypes: (searchParams.get("roofs") ?? "").split(","),
              tilt: readNumber(searchParams.get("tilt")),
              height: readNumber(searchParams.get("height")),
              ...workFromNames([...components, ...requirements]),
            },
            cfg.surcharges
          )
        ),
        fixedDays: null,
      }
    : null;
  const [slots, capableTeams] = await Promise.all([
    findAvailableStartDates({
      kWp,
      components,
      requirements,
      preferredTeamId,
      effort,
    }),
    loadCandidateTeams(undefined, undefined, "capability"),
  ]);

  const teams = teamsForRequirements(capableTeams, requirements);

  const heavyComponents = components.filter((c) => HEAVY_RE.test(c));

  return json({
    success: true,
    data: {
      slots,
      teams,
      // Components no Montageteam can do at the moment (→ no dates offered).
      uncoverable: uncoverableRequirements(requirements, capableTeams),
      earliestStart: earliestStart(components, cfg),
      leadTimeWeeks: leadTimeWeeks(components, cfg),
      // Transparency: exactly how the span and lead time were derived, so the
      // picker can explain the Regelwerk to the customer.
      explain: {
        kWp,
        durationDays: plannedDays(kWp, 1, cfg, effort),
        hasExtraWork: !!effort?.parts.length,
        durationPerTeam: durationDaysPerTeam(kWp, cfg),
        durationRules: cfg.durationRules,
        bufferDays: cfg.bufferDays ?? 0,
        leadBaseWeeks: cfg.leadBaseWeeks,
        leadHeavyWeeks: cfg.leadHeavyWeeks,
        heavyComponents,
      },
    },
  });
}

export const GET = publicRoute(handleGet);
