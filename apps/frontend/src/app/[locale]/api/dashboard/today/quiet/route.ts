import { NextRequest } from "next/server";
import { isOfficeStaff } from "@com.synergy/frontend-backend-dashboard/access";
import { loadWeeklyCheck } from "@com.synergy/frontend-backend-dashboard/closing/weeklyCheckRun";
import { getClerkEmailAddresses, json, requireUser } from "../../_auth";
import { requireFeature } from "../../_features";
import { readableSubmitsFilter } from "../../_readableSubmits";
import { failed, forbidden } from "../../_submitWrite";
import { companyRoute } from "../../_company";

const SHOWN = 20;

/**
 * GET: projects in which nothing happened for long, counted as in the
 * „Prüfliste“. Alone, because it reads much more than the rest of „Heute“.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!isOfficeStaff(gate.ctx)) return forbidden();
  const off = await requireFeature("todayPage");
  if (off) return off;
  try {
    const { open } = await loadWeeklyCheck({
      readable: await readableSubmitsFilter(gate.ctx, () =>
        getClerkEmailAddresses(gate.ctx.userId)
      ),
      withPrices: false,
    });
    const quiet = open
      .filter(({ rule }) => rule === "unchanged")
      // The fingerprint is the day of the last change: the oldest first.
      .sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
    return json({
      success: true,
      data: {
        total: quiet.length,
        projects: quiet
          .slice(0, SHOWN)
          .map(({ key, title, text, path }) => ({ key, title, text, path })),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
