import { NextRequest } from "next/server";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isDayKey } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { nextDay } from "@com.synergy/frontend-backend-dashboard/portal/availability";
import { bookingsBetween } from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import { jobsOfCompany } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openGuestSide } from "../../_guests";
import { badRequest, failed } from "../../_submitWrite";

const MAX_DAYS = 41;

/** Own appointments and jobs at others together, for six weeks from a day. */
async function handleGet(req: NextRequest) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  const from = req.nextUrl.searchParams.get("from");
  if (!isDayKey(from)) return badRequest();
  const to = nextDay(from, MAX_DAYS);
  try {
    const [bookings, jobs] = await Promise.all([
      bookingsBetween(from, to),
      jobsOfCompany([], ["accepted"]),
    ]);
    const entries = await Promise.all([
      ...bookings.map(async ({ id, submitId, name, ...booking }) => ({
        id,
        from: booking.from,
        to: booking.to,
        submitId,
        title: name || "Eigene Montage",
        owner: null as string | null,
      })),
      ...jobs
        .filter((job) => job.from <= to && job.to >= from)
        .map(async (job) => ({
          id: String(job._id),
          from: job.from,
          to: job.to,
          submitId: String(job.submitId),
          title: job.scope,
          owner: (await findCompany(job.tenantId))?.name ?? "",
        })),
    ]);
    entries.sort((a, b) => a.from.localeCompare(b.from));
    return json({ success: true, data: { from, to, entries } });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
