/**
 * „Fehlerbericht“: what went wrong in the background, collected for one mail
 * a day. Until now it was only in the log of Vercel, which nobody reads.
 * Server only.
 */
import Failure from "../db/models/failure";
import { dbConnect } from "../db/utils/mongodb";
import { failureReportMail } from "../helper/api/email/officeMails";
import { sendDashboardMail } from "../helper/api/email/sendDashboardMail";
import { noteOperations } from "../operations/notes";
import { isFeatureOn, readFeatures } from "../platform/featureStore";
import { isDocumentId } from "../platform/inputs";
import { failureCode, FailureKind } from "./failureKinds";
import { officeAddress } from "./officeAddress";
import { ownText } from "../builder/ownText";

/** Called through noteFailure.ts, which never throws. */
export async function storeFailure(
  kind: FailureKind,
  error: unknown,
  submitId?: string | null
): Promise<void> {
  await noteOperations([{ kind: "background", name: kind }]);
  if (!(await isFeatureOn("failureReport"))) return;
  await dbConnect();
  await Failure.create({
    kind,
    code: failureCode(error),
    submitId: isDocumentId(submitId) ? submitId : null,
  });
}

/** More than anybody would read; the mail says how many there were. */
const MAX_ENTRIES = 500;

export type FailureReportResult =
  | { sent: true; failures: number }
  | { sent: false; reason: "off" | "nothing" };

/**
 * One mail about everything that is new, or none. If it cannot be sent, the
 * entries stay new and come the next day.
 */
export async function sendFailureReport(
  origin: string,
  now: Date = new Date()
): Promise<FailureReportResult> {
  await dbConnect();
  const { active, config } = (await readFeatures()).failureReport;
  if (!active) return { sent: false, reason: "off" };
  const failures = await Failure.find({
    reportedAt: null,
    createdAt: { $lte: now },
  })
    .sort({ createdAt: -1 })
    .limit(MAX_ENTRIES)
    .lean();
  if (!failures.length) return { sent: false, reason: "nothing" };
  await sendDashboardMail(
    await officeAddress((config as { recipient: string }).recipient),
    failureReportMail(
      failures.map(({ kind, submitId, code, createdAt }) => ({
        kind,
        code,
        submitId: submitId ? String(submitId) : null,
        at: createdAt,
      })),
      origin,
      await ownText("failureReport")
    )
  );
  await Failure.updateMany(
    { _id: { $in: failures.map(({ _id }) => _id) } },
    { $set: { reportedAt: now } }
  );
  return { sent: true, failures: failures.length };
}
