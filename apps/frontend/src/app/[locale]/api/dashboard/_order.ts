import { NextRequest } from "next/server";
import {
  canManageOrder,
  canReadSubmit,
  isOfficeStaff,
  isSubmitOwner,
  OrderRole,
  orderRole,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { requireFeature } from "./_features";
import { forbidden, openSubmitForWrite, SubmitWriteGate } from "./_submitWrite";

export interface OrderGate extends SubmitWriteGate {
  role: OrderRole;
  /** Writes and checks: `canManageOrder`. */
  mayManage: boolean;
}

/** On which side of the Anfrage this user is. */
export const roleIn = async ({
  ctx,
  submit,
  getEmailAddresses,
}: SubmitWriteGate): Promise<OrderRole> =>
  orderRole(
    ctx,
    !isOfficeStaff(ctx) && (await isSubmitOwner(submit, getEmailAddresses))
  );

/**
 * Opens an Anfrage for material, extra work or papers: logged in, function
 * on, the user may read the Anfrage and is on one of the sides in `roles`.
 */
export async function openOrder(
  req: NextRequest,
  submitId: string,
  feature: FeatureKey,
  roles: readonly OrderRole[],
  otherIds: string[] = []
): Promise<OrderGate | { error: Response }> {
  const gate = await openSubmitForWrite(req, submitId, otherIds);
  if ("error" in gate) return gate;
  const { ctx, submit, getEmailAddresses } = gate;
  // Before the switch, so that strangers do not learn what is switched on.
  if (!(await canReadSubmit(ctx, submit, getEmailAddresses))) {
    return { error: forbidden() };
  }
  const off = await requireFeature(feature);
  if (off) return { error: off };
  const role = await roleIn(gate);
  if (!roles.includes(role)) return { error: forbidden() };
  return { ...gate, role, mayManage: canManageOrder(ctx, submit) };
}

export const NO_ORDER_RIGHT =
  "Das darf nur das Büro, und nur wer bei „Personen“ das Recht zum Schreiben hat.";
