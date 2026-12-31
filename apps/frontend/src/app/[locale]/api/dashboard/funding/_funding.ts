import { NextRequest } from "next/server";
import {
  AccessContext,
  canManageOffers,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  fundingChanges,
  type FundingInput,
} from "@com.synergy/frontend-backend-dashboard/adviser/funding";
import { recordChanges } from "../_audit";
import { requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { forbidden } from "../_submitWrite";

/** The list is for whoever makes offers; everyone else gets no answer. */
export async function openFunding(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  if (!canManageOffers(gate.ctx)) return { error: forbidden() };
  const off = await requireFeature("fundingInfo");
  return off ? { error: off } : gate;
}

/** Into the Änderungsprotokoll; a release for the website as such. */
export const recordFunding = (
  ctx: AccessContext,
  id: string,
  before: FundingInput | null,
  after: FundingInput | null
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "settings", entityId: id },
    !before ? "create" : !after ? "delete" : "update",
    (before?.released ?? false) !== (after?.released ?? false)
      ? "release"
      : "value",
    fundingChanges(before, after),
    `Förderung: ${(after ?? before)?.measure}`
  );
