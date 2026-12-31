import { NextRequest } from "next/server";
import { findLogo } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import { withoutCompany } from "../../../../../../lib/company";

/**
 * The logo of a company: stands in mails, at the sign-in and in the header.
 * Its name is made of its content, so it never changes. As a page of its own
 * it can do nothing.
 */
async function handleGet(
  _req: NextRequest,
  { params }: { params: { companyId: string; file: string } }
) {
  try {
    const logo = await findLogo(params.companyId, params.file);
    if (!logo) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(logo.bytes), {
      headers: {
        "Content-Type": logo.type,
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    console.error("COMPANY_LOGO_NOT_LOADED", error);
    return new Response(null, { status: 503 });
  }
}

export const GET = withoutCompany("logo", handleGet);
