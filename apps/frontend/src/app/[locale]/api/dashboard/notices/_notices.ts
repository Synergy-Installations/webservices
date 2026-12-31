import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { getClerkEmailAddresses, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { readableSubmitsFilter } from "../_readableSubmits";

/** Everybody with a login has their own; `readable`: their Anfragen. */
export async function openNotices(req: NextRequest): Promise<
  | {
      ctx: AccessContext;
      readable: () => Promise<Record<string, unknown>>;
    }
  | { error: Response }
> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("notificationCenter");
  if (off) return { error: off };
  const { ctx } = gate;
  return {
    ctx,
    readable: () =>
      readableSubmitsFilter(ctx, () => getClerkEmailAddresses(ctx.userId)),
  };
}
