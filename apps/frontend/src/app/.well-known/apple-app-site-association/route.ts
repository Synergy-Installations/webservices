import { NextResponse } from "next/server";
import { appleAppLinks } from "@com.synergy/frontend-backend-dashboard/app/appLinks";

export const dynamic = "force-dynamic";

/** iPhone: may links to the dashboard open in the app? 404 while not set up. */
export function GET() {
  const links = appleAppLinks(process.env.APPLE_TEAM_ID);
  return links
    ? NextResponse.json(links)
    : new NextResponse(null, { status: 404 });
}
