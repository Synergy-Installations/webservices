import { NextRequest } from "next/server";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { canSearchUsers } from "@com.synergy/frontend-backend-dashboard/access";
import {
  emailAddressRegex,
  normalizeEmailAddress,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { ownPeopleFilter } from "@com.synergy/frontend-backend-dashboard/platform/people";
import { getCurrentUser, json } from "../../_auth";
import { companyRoute } from "../../_company";

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Member picker: find users by first name, last name or e-mail.
 *
 * Only the office may search (`canSearchUsers`). Before, every logged-in
 * account, customers included, got the names and e-mail addresses of other
 * users from two letters on. It finds the people of this company; somebody
 * else only by the whole e-mail address, as an invitation does.
 */
async function handleGet(req: NextRequest) {
  // getCurrentUser connects to the database.
  const ctx = await getCurrentUser(req);
  if (!ctx) return json({ success: false, error: "Unauthorized" }, 401);
  if (!canSearchUsers(ctx)) {
    return json({ success: false, error: "Forbidden" }, 403);
  }

  const term = (req.nextUrl.searchParams.get("searchValue") ?? "")
    .trim()
    .slice(0, 100);
  // An empty search used to return every user incl. rights and phone.
  if (term.length < 2) return json({ success: true, data: [] });

  try {
    const pattern = escapeRegex(term);
    const matches = {
      $or: [
        { firstName: { $regex: pattern, $options: "i" } },
        { lastName: { $regex: pattern, $options: "i" } },
        { emailAddress: { $regex: pattern, $options: "i" } },
      ],
    };
    const address = normalizeEmailAddress(term);
    const users = await User.find({
      $or: [
        { $and: [await ownPeopleFilter(), matches] },
        ...(address ? [{ emailAddress: emailAddressRegex(address) }] : []),
      ],
    })
      // Only what the member picker shows — no rights, team or phone number.
      .select({
        firstName: 1,
        lastName: 1,
        emailAddress: 1,
        createdUserAuthId: 1,
      })
      .limit(20)
      .lean();

    return json({ success: true, data: users });
  } catch (error) {
    console.error(error);
    return json({ success: false }, 400);
  }
}

export const GET = companyRoute(handleGet, { costs: "search" });
