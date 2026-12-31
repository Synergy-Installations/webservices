import { NextRequest } from "next/server";
import { buildPersonalFeed } from "@com.synergy/frontend-backend-dashboard/portal/personalCalendar";
import { withoutCompany } from "../../../../../lib/company";

/**
 * The appointments of one person for their calendar program. No login: the
 * secret in the address is the credential, renewed in „Persönliche
 * Einstellungen“.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { token: string; locale: string } }
) {
  const token = decodeURIComponent(params.token).replace(/\.ics$/i, "");
  const feed = await buildPersonalFeed(
    token,
    `${req.nextUrl.origin}/${params.locale || "at-AT"}`
  );
  if (!feed) return new Response("Not found", { status: 404 });
  return new Response(feed, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="termine.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

export const GET = withoutCompany("calendarFeed", handleGet);
