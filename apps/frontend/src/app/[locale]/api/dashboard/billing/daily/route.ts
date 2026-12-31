import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { runDaily } from "@com.synergy/frontend-backend-dashboard/billing/billingRuns";
import { withoutCompany } from "../../../../../../lib/company";
import { json } from "../../_auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/**
 * The daily run, called by the schedule of the website (vercel.json). It has
 * to run there and not at Trigger.dev: the key for real money is used
 * nowhere else. Without CRON_SECRET nobody may start it.
 */
async function handleGet(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return json({ success: false, error: "Unauthorized" }, 401);
  }
  try {
    const result = await runDaily();
    // Each failure stands in the log already; the status makes it visible.
    return json(
      { success: !result.failed, data: result },
      result.failed ? 500 : 200
    );
  } catch (error) {
    console.error("BILLING_DAILY_FAILED", error);
    return json({ success: false, error: "Server error" }, 500);
  }
}

export const GET = withoutCompany("schedule", handleGet);
