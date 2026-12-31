import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { ActionRefused } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { PaymentRefused } from "@com.synergy/frontend-backend-dashboard/billing/gateway";
import { priceFrom } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { agreementText } from "@com.synergy/frontend-backend-dashboard/billing/changes";
import type { StoredSubscription } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionStore";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import type { CompanySummary } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  isOperatorId,
  OPERATOR_ID,
} from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { type AuditTarget, recordChanges } from "./_audit";
import { json, requireAdmin, requireUser } from "./_auth";
import { requireFeature } from "./_features";
import { linkLocale } from "./_invitations";
import { failed, notFound, readJsonBody } from "./_submitWrite";

/**
 * Admins of a company that is not the operator, while „Abos“ is on. These
 * routes also change something in readOnly: somebody has to be able to pay.
 */
export async function openSubscription(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("subscriptions");
  if (off) return { error: off };
  return gate.ctx.isOperator
    ? {
        error: json(
          { success: false, error: "Der Betreiber braucht kein Abo." },
          409
        ),
      }
    : { ctx: gate.ctx };
}

/** The operator, whose routes check the rights already (`operatorRoute`). */
export async function openOperatorBilling(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("subscriptions");
  return off ? { error: off } : gate;
}

/** What somebody can do something about gets its sentence, the rest a 500. */
export function billingFailed(error: unknown): Response {
  if (error instanceof ActionRefused) {
    return json(
      {
        success: false,
        error: error.message,
        ...(error.fields ? { fields: error.fields } : {}),
      },
      error.status
    );
  }
  if (error instanceof PaymentRefused) {
    return json({ success: false, error: error.message }, 409);
  }
  return failed(error);
}

export async function readBody(
  req: NextRequest
): Promise<Record<string, unknown>> {
  const body = await readJsonBody(req);
  return isObject(body) ? body : {};
}

/** Page „Abo“, with the address the person is at. */
export const subscriptionUrl = async (
  req: NextRequest,
  locale: string | undefined
): Promise<string> =>
  `${await linkOrigin(req.nextUrl.origin)}/${linkLocale(locale)}/dashboard/einstellungen/abo`;

/** Something about the subscription of one company, for the operator. */
export async function forCompany(
  companyId: string,
  work: (company: CompanySummary) => Promise<Response>
): Promise<Response> {
  const company = await findCompany(companyId);
  if (!company || isOperatorId(company.id)) return notFound();
  return runAsCompany(company.id, () => work(company));
}

/**
 * What the operator changed at one company, in the change log of the
 * operator. Only what is different.
 */
export const recordByOperator = (
  ctx: AccessContext,
  target: AuditTarget,
  changes: Parameters<typeof recordChanges>[4],
  label: string
): Promise<void> =>
  runAsCompany(OPERATOR_ID, () =>
    recordChanges(
      ctx,
      target,
      "update",
      "value",
      changes.filter(({ before, after }) => before !== after),
      label
    )
  );

/** For the change log. */
export const textOf = (subscription: StoredSubscription): string =>
  agreementText({
    ...subscription,
    netCents: priceFrom(
      subscription.baseCents,
      subscription.personCents,
      subscription.persons
    ).netCents,
  });
