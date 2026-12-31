import { NextResponse } from "next/server";
import { androidAppLinks } from "@com.synergy/frontend-backend-dashboard/app/appLinks";
import { withoutCompany } from "../../../lib/company";

export const dynamic = "force-dynamic";

/** Android: may links to the dashboard open in the app? 404 while not set up. */
function handleGet() {
  const links = androidAppLinks(process.env.ANDROID_CERT_SHA256);
  return links
    ? NextResponse.json(links)
    : new NextResponse(null, { status: 404 });
}

export const GET = withoutCompany("fixedText", handleGet);
