import { NextRequest } from "next/server";
import { sharedOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  calendarToken,
  setCalendarToken,
} from "@com.synergy/frontend-backend-dashboard/portal/personalCalendar";
import { json, requireUser } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed } from "../../_submitWrite";

const linkOf = (req: NextRequest, token: string | null) =>
  json({
    success: true,
    data: {
      link: token
        ? `${sharedOrigin(req.nextUrl.origin)}/at-AT/api/personal-calendar/${token}.ics`
        : null,
    },
  });

/** The secret address of the own calendar; null while there is none. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("personalCalendar");
  if (off) return off;
  try {
    return linkOf(req, await calendarToken(gate.ctx.dbUserId));
  } catch (error) {
    return failed(error);
  }
}

/** A new address. The one before stops at once. */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("personalCalendar");
  if (off) return off;
  try {
    return linkOf(req, await setCalendarToken(gate.ctx.dbUserId, true));
  } catch (error) {
    return failed(error);
  }
}

/** No address any more, whatever is switched on. */
async function handleDelete(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  try {
    return linkOf(req, await setCalendarToken(gate.ctx.dbUserId, false));
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { inReadOnly: true });
export const DELETE = companyRoute(handleDelete, { inReadOnly: true });
