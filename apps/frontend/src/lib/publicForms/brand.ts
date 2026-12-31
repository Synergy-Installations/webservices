import { mailLook } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import type { MailBrand } from "@com.synergy/frontend-backend-dashboard/mail/mailBrand";
import {
  companyIdentity,
  siteOrigin,
} from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";

/** Null for the operator: its mails stay as they always were. */
export async function mailBrand(): Promise<MailBrand | null> {
  const { isOperator, name } = await companyIdentity();
  if (isOperator) return null;
  const [{ color, logoUrl }, origin] = await Promise.all([
    mailLook(),
    siteOrigin(),
  ]);
  return { name, color, logoUrl, dashboard: `${origin}/dashboard` };
}
