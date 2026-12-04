import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { buildTeamFeed } from "@com.synergy/frontend-backend-dashboard/montageExternalCalendar";

/**
 * Public, token-protected ICS feed of one Montageteam's confirmed bookings —
 * subscribed to from Google / Apple / Outlook. No Clerk session: the secret
 * token in the URL is the credential (rotatable in the dashboard).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { token: string; locale: string } }
) {
  const token = decodeURIComponent(params.token).replace(/\.ics$/i, "");
  await dbConnect();

  const feed = await buildTeamFeed(
    token,
    `${req.nextUrl.origin}/${params.locale || "at-AT"}`
  );
  if (!feed) return new Response("Not found", { status: 404 });

  return new Response(feed, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="montagekalender.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
