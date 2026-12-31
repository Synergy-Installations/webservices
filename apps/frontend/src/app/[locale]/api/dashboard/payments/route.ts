import { NextRequest } from "next/server";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { paymentRows } from "@com.synergy/frontend-backend-dashboard/closing/paymentStore";
import { sortedJobMoney } from "@com.synergy/frontend-backend-dashboard/portal/jobMoney";
import { loadJobMoney } from "@com.synergy/frontend-backend-dashboard/portal/jobMoneyStore";
import { getClerkEmailAddresses, json } from "../_auth";
import { companyRoute } from "../_company";
import { openPrices } from "../partners/_prices";
import { readableSubmitsFilter } from "../_readableSubmits";
import { failed } from "../_submitWrite";

/**
 * All released invoices with what is paid of them, only of the Anfragen the
 * user may read, and only for who may see prices. `jobs`: those to other
 * companies, whose state is up to them.
 */
async function handleGet(req: NextRequest) {
  const gate = await openPrices(req, "read", ["paymentTracking"]);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  try {
    const readable = await readableSubmitsFilter(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    const [rows, jobs] = await Promise.all([
      paymentRows(ctx, readable),
      loadJobMoney(ctx),
    ]);
    return json({
      success: true,
      data: {
        rows,
        jobs: sortedJobMoney(jobs),
        mayWrite: canManageOffers(ctx),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
