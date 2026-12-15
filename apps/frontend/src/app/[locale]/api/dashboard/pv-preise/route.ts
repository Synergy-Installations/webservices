import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { parsePriceList } from "@com.synergy/frontend-backend-dashboard/pvPrices";
import {
  loadPriceListInfo,
  removePriceList,
  savePriceList,
} from "@com.synergy/frontend-backend-dashboard/pvPriceListStore";
import { json, requireAdmin } from "../_auth";

export const runtime = "nodejs";

/**
 * The price list of the PV-Konfigurator, for admins only. The answers name its
 * date and systems, never a price.
 */
async function answer(change?: () => Promise<void>): Promise<Response> {
  try {
    await dbConnect();
    await change?.();
    return json({ success: true, data: await loadPriceListInfo() });
  } catch (error) {
    console.error("PV price list:", error);
    return json(
      { success: false, error: "Das hat nicht geklappt. Bitte noch einmal." },
      500
    );
  }
}

export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req);
  return "error" in gate ? gate.error : answer();
}

export async function PUT(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const result = parsePriceList(await req.json().catch(() => null));
  if ("error" in result) {
    return json({ success: false, error: result.error }, 400);
  }
  return answer(() => savePriceList(result.list));
}

export async function DELETE(req: NextRequest) {
  const gate = await requireAdmin(req);
  return "error" in gate ? gate.error : answer(removePriceList);
}
