import { NextRequest } from "next/server";
import mongoose, { isValidObjectId } from "mongoose";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { requireMontageAdmin, json } from "../../../_auth";

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Approve a pending application. Body:
 *   { mode: "new", name, color, activate? } → create a new Team for the
 *                                         applicant; `activate` makes it
 *                                         bookable right away (default false,
 *                                         so the crew can enter absences first)
 *   { mode: "existing", teamId }        → add the applicant to an existing Team
 * The application's capabilities are copied to the new team, or merged into
 * the existing team's capabilities.
 * Runs in one transaction so an application can never be approved twice and
 * the user never ends up half-assigned.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "invalid body" }, 400);
  }

  const session = await mongoose.startSession();
  try {
    let teamId: mongoose.Types.ObjectId | null = null;
    await session.withTransaction(async () => {
      const application = await MontageTeamApplication.findOne({
        _id: params.id,
        status: "pending",
      }).session(session);
      if (!application) throw new HttpError(409, "NOT_PENDING");

      if (body?.mode === "existing") {
        if (!isValidObjectId(body.teamId)) {
          throw new HttpError(400, "teamId required");
        }
        const team = await Team.findById(body.teamId).session(session);
        if (!team) throw new HttpError(404, "TEAM_NOT_FOUND");
        teamId = team._id;
        if (application.capabilities?.length) {
          await Team.updateOne(
            { _id: team._id },
            {
              $addToSet: { capabilities: { $each: application.capabilities } },
            },
            { session }
          );
        }
      } else {
        const name =
          typeof body?.name === "string" && body.name.trim()
            ? body.name.trim().slice(0, 100)
            : application.companyName;
        const color = HEX.test(body?.color) ? body.color : "#0CC0DF";
        const [team] = await Team.create(
          [
            {
              name,
              color,
              active: body?.activate === true,
              capabilities: application.capabilities ?? [],
            },
          ],
          { session }
        );
        teamId = team._id;
      }

      const user = await User.findOneAndUpdate(
        { _id: application.dbUserId },
        { $set: { montageTeamId: teamId } },
        { session, new: true }
      );
      if (!user) throw new HttpError(404, "USER_NOT_FOUND");
      // Guard against a silently dropped write (e.g. a stale schema): never
      // mark the application approved unless the applicant really joined.
      if (String(user.montageTeamId) !== String(teamId)) {
        throw new HttpError(500, "MEMBERSHIP_NOT_SAVED");
      }

      application.status = "approved";
      application.teamId = teamId;
      application.reviewedBy = gate.ctx.userId;
      application.reviewedAt = new Date();
      await application.save({ session });
    });
    return json({ success: true, data: { teamId } });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return json({ success: false, error: error.message }, error.status);
    }
    return json(
      { success: false, error: String(error?.message ?? error) },
      400
    );
  } finally {
    await session.endSession();
  }
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
