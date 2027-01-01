import type { NextRequest } from "next/server";
import User from "@com.synergy/frontend-backend-dashboard/user";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { requireFeature } from "./_features";
import { forbidden, openSubmitForWrite } from "./_submitWrite";

/**
 * Other people's conversations with the assistant about an Anfrage: only
 * administrators of its company, and never somebody of the platform whom the
 * company let in for help.
 */
export async function openForOffice(
  req: NextRequest,
  id: string
): Promise<{ ctx: AccessContext; submitId: string } | { error: Response }> {
  const gate = await openSubmitForWrite(req, id);
  if ("error" in gate) return gate;
  const { ctx, submitId } = gate;
  if (!ctx.isAdmin || ctx.support) return { error: forbidden() };
  const off = await requireFeature("assistantOfficeReads");
  return off ? { error: off } : { ctx, submitId };
}

/** Also of those who have left, as long as they have an account. */
export async function namesOfOwners(
  ids: readonly string[]
): Promise<Map<string, string>> {
  const users = await User.find(
    { _id: { $in: Array.from(new Set(ids)) } },
    "firstName lastName emailAddress"
  ).lean<
    {
      _id: unknown;
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string | null;
    }[]
  >();
  return new Map(
    users.map(({ _id, firstName, lastName, emailAddress }) => [
      String(_id),
      [firstName, lastName].filter(Boolean).join(" ") || emailAddress || "",
    ])
  );
}
