import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { findCompanyDetails } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { GuestProblem } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  hasJobs,
  isAskedByMail,
} from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import {
  GUEST_REFUSALS,
  type GuestRefusal,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { getClerkEmailAddresses, json, requireUser } from "./_auth";
import { failed, forbidden, notFound } from "./_submitWrite";

/** The company does jobs for others: its admins look after them. */
export interface GuestGate {
  ctx: AccessContext;
  /** Confirmed addresses: offers to them are open to this person. */
  emailAddresses: string[];
}

export const refuseGuest = (code: GuestRefusal, status = 409): Response =>
  json({ success: false, error: GUEST_REFUSALS[code], code }, status);

export const guestFailed = (error: unknown): Response =>
  error instanceof GuestProblem ? refuseGuest(error.code) : failed(error);

/**
 * Doing jobs for others needs neither a subscription nor a switch of one's
 * own: it is there once somebody offers a job, and for whoever has the
 * function anyway. A helper of the operator does not stand in for the
 * company: offers to their own address are none of its.
 */
export async function openGuestSide(
  req: NextRequest
): Promise<GuestGate | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const { ctx } = gate;
  if (!ctx.isAdmin) return { error: forbidden() };
  const emailAddresses = ctx.support
    ? []
    : await getClerkEmailAddresses(ctx.userId);
  if (!(await takesJobs(ctx, emailAddresses))) return { error: notFound() };
  return { ctx, emailAddresses };
}

export const takesJobs = async (
  ctx: AccessContext,
  emailAddresses: readonly string[]
): Promise<boolean> =>
  ctx.isAdmin &&
  // The operator has the function to give jobs away, not to do them.
  ((!isOperatorId(ctx.company.id) && (await isFeatureOn("guestCompanies"))) ||
    (await hasJobs(emailAddresses)));

/** „Aufträge“ in the menu: jobs of other companies, or an offer. */
export async function hasJobsToShow(
  ctx: AccessContext,
  /** How many the person belongs to. */
  companies: number
): Promise<boolean> {
  if (!ctx.isAdmin && companies) return false;
  try {
    const emailAddresses = ctx.support
      ? []
      : await getClerkEmailAddresses(ctx.userId);
    return ctx.isAdmin
      ? await takesJobs(ctx, emailAddresses)
      : await isAskedByMail(emailAddresses);
  } catch (error) {
    console.error("JOBS_NOT_LOADED", error);
    return false;
  }
}

/** Signed up, and the operator has not let the company in yet. */
export const awaitsRelease = async (ctx: AccessContext): Promise<boolean> =>
  !!(await findCompanyDetails(ctx.company.id))?.awaitsRelease;
