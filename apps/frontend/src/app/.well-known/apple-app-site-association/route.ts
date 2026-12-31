import { NextResponse } from "next/server";
import { appleAppLinks } from "@com.synergy/frontend-backend-dashboard/app/appLinks";
import { withoutCompany } from "../../../lib/company";

export const dynamic = "force-dynamic";

/** iPhone: may links to the dashboard open in the app? 404 while not set up. */
function handleGet() {
  const links = appleAppLinks(process.env.APPLE_TEAM_ID);
  return links
    ? NextResponse.json(links)
    : new NextResponse(null, { status: 404 });
}

export const GET = withoutCompany("fixedText", handleGet);
