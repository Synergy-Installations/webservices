import { NextResponse } from "next/server";
import { isWebsiteAssistantOpen } from "@com.synergy/frontend-backend-dashboard/assistant/limits";

export const runtime = "nodejs";
/** The pages stay static; only this small answer is asked for each time. */
export const dynamic = "force-dynamic";

/**
 * Public: does the website show the assistant or the WhatsApp button? Says
 * nothing about why, and may be a minute old.
 */
export async function GET() {
  return NextResponse.json(
    { open: await isWebsiteAssistantOpen() },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
  );
}
