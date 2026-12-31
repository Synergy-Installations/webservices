/**
 * „Firma schließen“: an admin of the company of the frame asks for it and can
 * think again; nothing is deleted here (deletion.ts). Server only.
 */
import { DELETED_ACCOUNT } from "../portal/accountRules";
import { Types } from "mongoose";
import { personLabel } from "../auth/invitations";
import { isRunning } from "../billing/subscriptionRules";
import CompanyModel, { type CompanyInterface } from "../db/models/company";
import SubscriptionModel, {
  type SubscriptionInterface,
} from "../db/models/subscription";
import User from "../db/models/user";
import { dbConnect } from "../db/utils/mongodb";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { clearCompanyCache } from "../platform/companies";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { companyIdentity, linkOrigin } from "../platform/companyIdentity";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { adminAddresses, mailFromOperator } from "./adminMails";
import {
  type ClosingPage,
  type ClosingView,
  deleteFrom,
  type EndRow,
  isKeptTimeOver,
  type RunningPlan,
  whyNoClosing,
} from "./closing";
import { DATA_AREAS, type DataArea } from "./dataAreas";
import { DATA_PATH } from "./dataExportStore";
import { say } from "../language/serverLanguage";

export type StoredCompany = Pick<
  CompanyInterface,
  "_id" | "name" | "state" | "closing" | "deletion"
>;

export async function readOwnCompany(): Promise<StoredCompany | null> {
  await dbConnect();
  return CompanyModel.findById(
    currentCompanyId(),
    "name state closing deletion"
  ).lean<StoredCompany>();
}

/** Of the company of the frame; null if it never looked at „Abo“. */
export async function runningPlan(): Promise<RunningPlan | null> {
  const plan = await SubscriptionModel.findOne(
    {},
    "state cancelAtPeriodEnd"
  ).lean<Pick<SubscriptionInterface, "state" | "cancelAtPeriodEnd">>();
  return (
    plan && {
      isRunning: isRunning(plan.state),
      isCancelled: !!plan.cancelAtPeriodEnd,
    }
  );
}

/**
 * What of an area goes when the company is deleted: a filter, or null if
 * nothing does.
 */
export function whatGoes(
  { end }: Pick<DataArea, "end">,
  /** The years in which invoices are kept are over. */
  isTimeOver: boolean
): Record<string, unknown> | null {
  if (end === "delete" || (isTimeOver && end.forYears)) return {};
  return end.except ?? null;
}

/** Everything of the company of the frame: what goes, what stays and why. */
export async function endList(isTimeOver: boolean): Promise<EndRow[]> {
  const rows = await Promise.all(
    DATA_AREAS.map(async (area) => {
      const [model] = area.models;
      const filter = whatGoes(area, isTimeOver);
      const all = await model.countDocuments({});
      const goes = !filter
        ? 0
        : Object.keys(filter).length
          ? await model.countDocuments(filter)
          : all;
      const stays = all - goes;
      return {
        name: area.name,
        goes,
        stays,
        why: stays && area.end !== "delete" ? area.end.keep : "",
      };
    })
  );
  return rows.filter(({ goes, stays }) => goes + stays > 0);
}

export async function closingView({
  closing,
}: Pick<StoredCompany, "closing">): Promise<ClosingView | null> {
  if (!closing) return null;
  const person = await User.findById(
    closing.askedBy,
    "firstName lastName emailAddress"
  ).lean<Parameters<typeof personLabel>[0]>();
  return {
    askedAt: new Date(closing.askedAt).toISOString(),
    askedBy: person ? personLabel(person) : say(DELETED_ACCOUNT),
    reason: closing.reason ?? "",
    deleteFrom: new Date(closing.deleteFrom).toISOString(),
  };
}

export const listFor = (company: StoredCompany, now: Date) =>
  endList(isKeptTimeOver(company.deletion?.keptUntil ?? null, now));

/** Null for the operator: SYNERGIE itself is never closed. */
export async function closingPage(
  now = new Date()
): Promise<ClosingPage | null> {
  if (isOperatorId(currentCompanyId())) return null;
  const company = await readOwnCompany();
  if (!company) return null;
  const [closing, { days }, plan, list] = await Promise.all([
    closingView(company),
    featureConfig("companyClosing"),
    runningPlan(),
    listFor(company, now),
  ]);
  return {
    company: company.name,
    closing,
    days,
    whyNot: whyNoClosing(plan),
    list,
  };
}

/** From now on the time to think again runs. Asking twice changes nothing. */
export async function askToClose(
  askedBy: string,
  reason: string,
  now = new Date()
): Promise<{ problem: string } | { deleteFrom: Date; isNew: boolean } | null> {
  if (isOperatorId(currentCompanyId())) return null;
  await dbConnect();
  const problem = whyNoClosing(await runningPlan());
  if (problem) return { problem };
  const { days } = await featureConfig("companyClosing");
  const from = deleteFrom(now, days);
  const { matchedCount } = await CompanyModel.updateOne(
    { _id: currentCompanyId(), closing: null, deletion: null },
    {
      $set: {
        closing: {
          askedAt: now,
          askedBy: new Types.ObjectId(askedBy),
          reason,
          deleteFrom: from,
        },
      },
    }
  );
  if (matchedCount) {
    clearCompanyCache();
    return { deleteFrom: from, isNew: true };
  }
  const company = await readOwnCompany();
  return company?.closing && !company.deletion
    ? { deleteFrom: new Date(company.closing.deleteFrom), isNew: false }
    : null;
}

/** They thought again. False if there was nothing to take back. */
export async function takeBackClosing(): Promise<boolean> {
  await dbConnect();
  const { matchedCount } = await CompanyModel.updateOne(
    { _id: currentCompanyId(), closing: { $ne: null }, deletion: null },
    { $unset: { closing: "" } }
  );
  if (matchedCount) clearCompanyCache();
  return matchedCount > 0;
}

/**
 * To every admin of the company, so that no one closes it behind the back of
 * the others, and to the operator. Never fails what was asked.
 */
export async function tellAboutClosing(
  company: { id: string; name: string },
  what: { by: string; deleteFrom: Date | null },
  requestOrigin: string
): Promise<void> {
  try {
    const day = what.deleteFrom && formatDay(todayInVienna(what.deleteFrom));
    const [addresses, origin, hasExport] = await Promise.all([
      adminAddresses(),
      linkOrigin(requestOrigin),
      isFeatureOn("dataExport"),
    ]);
    await mailFromOperator(
      addresses,
      buildDashboardMail({
        subject: day
          ? `„${company.name}“ wird geschlossen`
          : `„${company.name}“ bleibt bestehen`,
        paragraphs: day
          ? [
              `${what.by} hat beantragt, die Firma „${company.name}“ im Dashboard zu schließen.`,
              `Bis ${day} bleibt alles, wie es ist, und jeder Administrator kann es zurücknehmen. Danach löschen wir die Daten. Das lässt sich nicht rückgängig machen.`,
              ...(hasExport
                ? ["Holen Sie sich vorher Ihre Daten, auf derselben Seite."]
                : []),
            ]
          : [
              `${what.by} hat das Schließen der Firma „${company.name}“ zurückgenommen. Es wird nichts gelöscht.`,
            ],
        button: { label: "Ansehen", url: `${origin}${DATA_PATH}` },
      })
    );
    await tellOperator(company, day, requestOrigin);
  } catch (error) {
    console.error("CLOSING_NOTICE_FAILED", error);
  }
}

const tellOperator = (
  { id, name }: { id: string; name: string },
  day: string | null,
  requestOrigin: string
): Promise<void> =>
  runAsCompany(OPERATOR_ID, async () => {
    const { office } = await companyIdentity();
    if (!office) return;
    await sendDashboardMail(
      office,
      buildDashboardMail({
        subject: day
          ? `„${name}“ möchte schließen`
          : `„${name}“ bleibt doch bestehen`,
        paragraphs: day
          ? [
              `Die Firma „${name}“ hat beantragt, ihren Bereich zu schließen.`,
              `Bis ${day} kann sie es zurücknehmen. Danach löschen Sie die Daten auf der Seite der Firma. Von selbst wird nichts gelöscht.`,
            ]
          : [
              `Die Firma „${name}“ hat das Schließen zurückgenommen. Sie müssen nichts tun.`,
            ],
        button: {
          label: "Firma ansehen",
          url: `${await linkOrigin(requestOrigin)}/at-AT/dashboard/betreiber/firmen/${id}`,
        },
      })
    );
  });
