import { NextRequest, NextResponse } from "next/server";
import { lookUpAddress } from "@com.synergy/frontend-backend-dashboard/companies/addressStore";
import { withoutCompany } from "../../../../lib/company";

/**
 * What opens under `?host=…`, for the middleware (src/lib/address): it runs
 * where the database cannot be reached. Says only what the address shows to
 * everybody anyway.
 */
async function handleGet(req: NextRequest) {
  try {
    return NextResponse.json(
      await lookUpAddress(req.nextUrl.searchParams.get("host")),
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("COMPANY_ADDRESS_NOT_FOUND", error);
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  }
}

export const GET = withoutCompany("address", handleGet);
