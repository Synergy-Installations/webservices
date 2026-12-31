/** When somebody of a company last worked here, to the hour. Server only. */
import CompanyModel from "../db/models/company";
import { isOperatorId } from "../platform/tenant";

const HOUR_MS = 60 * 60 * 1000;
const noted = new Map<string, number>();

/**
 * Called with every request of a member; writes at most once an hour. Never
 * fails the request.
 */
export async function noteActivity(
  companyId: string,
  now = new Date()
): Promise<void> {
  if (isOperatorId(companyId)) return;
  const hourAgo = now.getTime() - HOUR_MS;
  if ((noted.get(companyId) ?? 0) > hourAgo) return;
  noted.set(companyId, now.getTime());
  try {
    await CompanyModel.updateOne(
      { _id: companyId, lastActiveAt: { $not: { $gt: new Date(hourAgo) } } },
      { $set: { lastActiveAt: now } },
      { timestamps: false }
    );
  } catch (error) {
    console.error("COMPANY_ACTIVITY_NOT_SAVED", error);
  }
}
