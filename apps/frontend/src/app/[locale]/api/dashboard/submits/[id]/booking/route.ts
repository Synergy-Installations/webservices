import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import { requireUser, getClerkEmailAddresses, json } from "../../../_auth";

/**
 * The confirmed Montagetermin of one Submit, readable by everyone who may read
 * the Submit (customer, members, admins). Read-only — planning stays with the
 * admin endpoints under /api/dashboard/montage.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const submit = await Submit.findById(params.id)
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<any>();
  if (!submit) return json({ success: false, error: "Not found" }, 404);

  const allowed = await canReadSubmit(ctx, submit, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  if (!allowed) return json({ success: false, error: "Forbidden" }, 403);

  const booking = await Booking.findOne({
    inquiryId: params.id,
    status: "confirmed",
  })
    .select({
      startDate: 1,
      endDate: 1,
      workingDays: 1,
      durationDays: 1,
      teamCount: 1,
      teamIds: 1,
      status: 1,
      customerName: 1,
      address: 1,
      kWp: 1,
      components: 1,
    })
    .lean();

  return json({ success: true, data: booking ?? null });
}
