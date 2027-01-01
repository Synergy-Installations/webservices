/**
 * „So geht’s los“ on the start page of a new company: what is done is read
 * off the company, so the list ticks itself off. Server only; for admins.
 */
import CompanyStart, { COMPANY_START_ID } from "../db/models/companyStart";
import ImportRun from "../db/models/importRun";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import { findCompanyDetails } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { listMembers } from "../platform/companyMembers";
import { isFeatureOn } from "../platform/featureStore";
import { ownDocumentId } from "../platform/perCompany";
import { isOperatorId } from "../platform/tenant";
import { findSample } from "./sampleProject";
import type { StartList } from "./startSteps";

export async function loadStart(): Promise<StartList | null> {
  const companyId = currentCompanyId();
  if (isOperatorId(companyId)) return null;
  await dbConnect();
  const [company, members, project, sampleId, stored, hasPlans] =
    await Promise.all([
      findCompanyDetails(companyId),
      listMembers(),
      Submit.exists(NOT_SAMPLE),
      findSample(),
      CompanyStart.findById(ownDocumentId(COMPANY_START_ID)).lean<{
        dismissedAt?: Date | null;
      }>(),
      isFeatureOn("subscriptions"),
    ]);
  const plan = hasPlans ? await hasPlan() : null;
  const isImported = (await isFeatureOn("dataImport"))
    ? !!(await ImportRun.exists({ state: "done" }))
    : undefined;
  const done = {
    look: !!company?.look.logo || !!company?.look.color,
    people: members.length > 1,
    project: !!project,
    // Left out of the list while „Importieren“ is off.
    import: isImported,
    ...(plan === null ? {} : { plan }),
  };
  return {
    done,
    sampleId,
    isDismissed: !!stored?.dismissedAt,
  };
}

async function hasPlan(): Promise<boolean> {
  // Imported here: asks for functions itself.
  const { ownSubscription } = await import("../billing/subscriptionStore");
  return !!(await ownSubscription()).planId;
}

export async function setStartDismissed(isDismissed: boolean): Promise<void> {
  await dbConnect();
  await CompanyStart.updateOne(
    { _id: ownDocumentId(COMPANY_START_ID) },
    { $set: { dismissedAt: isDismissed ? new Date() : null } },
    { upsert: true }
  );
}
