import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  endSubscription,
  saveAgreement,
  startAgreed,
  subscriptionDetails,
} from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { CompanySummary } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { json } from "../../../_auth";
import {
  billingFailed,
  forCompany,
  openOperatorBilling,
  readBody,
  recordByOperator,
  textOf,
} from "../../../_billing";
import { operatorRoute } from "../../../_company";

export const maxDuration = 60;

interface Context {
  params: { companyId: string };
}

const record = (
  ctx: AccessContext,
  company: CompanySummary,
  changes: Parameters<typeof recordByOperator>[2]
) =>
  recordByOperator(
    ctx,
    { entityType: "subscription", entityId: company.id },
    changes,
    `Abo ${company.name}`
  );

async function handleGet(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return await forCompany(params.companyId, async (company) =>
      json({ success: true, data: await subscriptionDetails(company) })
    );
  } catch (error) {
    return billingFailed(error);
  }
}

/** `{ mayPayByInvoice, extraTimeUntil }`, each on its own. */
async function handlePatch(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const body = await readBody(req);
  try {
    return await forCompany(params.companyId, async (company) => {
      const { before, after } = await saveAgreement(body);
      const yes = (value: boolean) => (value ? "Ja" : "Nein");
      const day = (value: Date | null) =>
        value ? formatDay(todayInVienna(new Date(value))) : null;
      await record(gate.ctx, company, [
        {
          key: "Auf Rechnung erlaubt",
          before: yes(before.mayPayByInvoice),
          after: yes(after.mayPayByInvoice),
        },
        {
          key: "Mehr Zeit bis",
          before: day(before.extraTimeUntil),
          after: day(after.extraTimeUntil),
        },
      ]);
      return json({ success: true, data: await subscriptionDetails(company) });
    });
  } catch (error) {
    return billingFailed(error);
  }
}

/**
 * Starts a plan „auf Rechnung“: `{ planId, interval, persons, baseCents,
 * personCents, trialDays }`; without prices those of the plan.
 */
async function handlePost(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const body = await readBody(req);
  try {
    return await forCompany(params.companyId, async (company) => {
      const subscription = await startAgreed(body);
      await record(gate.ctx, company, [
        {
          key: "Paket auf Rechnung gestartet",
          before: null,
          after: textOf(subscription),
        },
      ]);
      return json({ success: true, data: await subscriptionDetails(company) });
    });
  } catch (error) {
    return billingFailed(error);
  }
}

/** Ends what runs today; the company can still read and export. */
async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return await forCompany(params.companyId, async (company) => {
      const subscription = await endSubscription();
      await record(gate.ctx, company, [
        { key: "Paket beendet", before: textOf(subscription), after: null },
      ]);
      return json({ success: true, data: await subscriptionDetails(company) });
    });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const PATCH = operatorRoute(handlePatch);
export const POST = operatorRoute(handlePost);
export const DELETE = operatorRoute(handleDelete);
