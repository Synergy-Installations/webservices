import { NextRequest } from "next/server";
import {
  evaluate,
  type EvaluationInput,
  parseRange,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluation";
import {
  comparedRange,
  compareSections,
  isComparison,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluationCompare";
import {
  loadBilled,
  loadPaid,
  loadStays,
  loadTeamHours,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluationData";
import { servicesOfProjects } from "@com.synergy/frontend-backend-dashboard/closing/evaluationServices";
import type { EvaluationRange } from "@com.synergy/frontend-backend-dashboard/closing/evaluationRows";
import { loadProjects } from "@com.synergy/frontend-backend-dashboard/closing/projects";
import { loadTeamDays } from "@com.synergy/frontend-backend-dashboard/closing/teamDays";
import { loadJobMoney } from "@com.synergy/frontend-backend-dashboard/portal/jobMoneyStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { getClerkEmailAddresses, json } from "../_auth";
import { openPrices } from "../partners/_prices";
import { readableSubmitsFilter } from "../_readableSubmits";
import { badRequest, failed } from "../_submitWrite";
import { companyRoute } from "../_company";

export const maxDuration = 60;

/**
 * ?from=…&to=…: the numbers of „Auswertung“, only about the Anfragen the
 * user may read. For who manages Angebote und Preise. `compare` adds the
 * same numbers of an earlier time, `service` leaves only the projects with
 * this „Leistung“.
 */
async function handleGet(req: NextRequest) {
  const gate = await openPrices(req, "write", ["evaluation"]);
  if ("error" in gate) return gate.error;
  const { searchParams } = req.nextUrl;
  const range = parseRange(searchParams.get("from"), searchParams.get("to"));
  if ("error" in range) return badRequest(range.error);
  const comparison = searchParams.get("compare") ?? "none";
  if (!isComparison(comparison)) {
    return badRequest("Diesen Vergleich gibt es nicht.");
  }
  const wanted = searchParams.get("service") || undefined;
  const compared = comparedRange(range.value, comparison);
  try {
    const { ctx } = gate;
    /** Everything both times need; the earlier one starts first. */
    const all = { from: (compared ?? range.value).from, to: range.value.to };
    const ifOn = async <T>(
      feature: Parameters<typeof isFeatureOn>[0],
      load: (time: EvaluationRange) => Promise<T>
    ) => ((await isFeatureOn(feature)) ? load(all) : null);
    const [projects, invoices, payments, jobs, hours, teams, teamsBefore] =
      await Promise.all([
        readableSubmitsFilter(ctx, () =>
          getClerkEmailAddresses(ctx.userId)
        ).then(loadProjects),
        ifOn("invoiceDrafts", loadBilled),
        ifOn("paymentTracking", loadPaid),
        loadJobMoney(ctx),
        // Hours are entered with the Zusatzleistungen.
        ifOn("extraServices", loadTeamHours),
        loadTeamDays(range.value),
        compared ? loadTeamDays(compared) : [],
      ]);
    const services = servicesOfProjects(projects);
    // The assistant knows the name.
    const service =
      wanted &&
      services.find(({ key, name }) => key === wanted || name === wanted)?.key;
    // Else the numbers of everything would stand there as those of one.
    if (wanted && !service) {
      return badRequest("Zu dieser Leistung gibt es kein Projekt.");
    }
    const facts: Omit<EvaluationInput, "teams" | "range"> = {
      projects,
      stays: await loadStays(projects),
      invoices,
      payments,
      jobs,
      hours,
      service: service || undefined,
      today: todayInVienna(),
      dayOf: (at) => todayInVienna(new Date(at)),
    };
    const sections = evaluate({ ...facts, teams, range: range.value });
    return json({
      success: true,
      data: compared
        ? compareSections(
            sections,
            evaluate({ ...facts, teams: teamsBefore, range: compared })
          )
        : sections,
      ...(services.length > 1 ? { services } : {}),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "overview" });
