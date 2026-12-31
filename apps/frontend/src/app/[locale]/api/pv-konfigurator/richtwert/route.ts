import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { parsePvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import { guidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { loadPriceList } from "@com.synergy/frontend-backend-dashboard/pvPriceListStore";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

/**
 * Public: the rounded price range for a plan. The price list itself never
 * leaves the server.
 */
async function handlePost(req: NextRequest) {
  if (!(await isFeatureOn("pvConfigurator"))) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const plan = parsePvPlan(await req.json().catch(() => null));
  if (!plan) return NextResponse.json({ error: "No plan" }, { status: 400 });
  try {
    await dbConnect();
    return NextResponse.json(guidePrices(await loadPriceList(), plan));
  } catch (error) {
    console.error("PV guide price:", error);
    return NextResponse.json({ error: "Not available" }, { status: 500 });
  }
}

export const POST = publicRoute(handlePost);
