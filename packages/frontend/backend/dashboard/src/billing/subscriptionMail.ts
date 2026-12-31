/** Sends the mails about the subscription of the company of the frame. Server only. */
import User from "../db/models/user";
import { ADMIN_RIGHTS } from "../auth/access";
import { sendDashboardMailEach } from "../helper/api/email/sendDashboardMail";
import { findCompany } from "../platform/companies";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { backgroundOrigin } from "../platform/companyIdentity";
import { membersWithRights } from "../platform/companyMembers";
import { isEmail } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";
import {
  type BillingMailFacts,
  type BillingMailKind,
  buildBillingMail,
  buildInvoiceDueMail,
} from "./billingMails";
import {
  claimNotice,
  returnNotice,
  type StoredSubscription,
} from "./subscriptionStore";

/** The admins of the company of the frame and one more, each once. */
async function recipients(more = ""): Promise<string[]> {
  const admins = await membersWithRights(ADMIN_RIGHTS);
  const users = await User.find(
    { _id: { $in: admins.map(({ userId }) => userId) } },
    "emailAddress"
  ).lean<{ emailAddress?: string }[]>();
  const found = new Map<string, string>();
  for (const address of [
    ...users.map(({ emailAddress }) => emailAddress ?? ""),
    more,
  ]) {
    if (isEmail(address)) found.set(address.toLowerCase(), address);
  }
  return Array.from(found.values());
}

export const SUBSCRIPTION_PATH = "/at-AT/dashboard/einstellungen/abo";

/**
 * Each `key` goes out once. Never throws: what happened with the
 * subscription counts, with or without a mail. If nobody could be reached,
 * the next daily run tries again.
 */
export async function sendBillingMail(
  kind: BillingMailKind,
  key: string,
  subscription: StoredSubscription,
  facts: Pick<BillingMailFacts, "day" | "price">
): Promise<void> {
  if (!(await claimNotice(key))) return;
  try {
    const [company, origin, addresses] = await Promise.all([
      findCompany(currentCompanyId()),
      backgroundOrigin(),
      recipients(subscription.invoiceData.email),
    ]);
    if (!addresses.length) return;
    const content = buildBillingMail(kind, {
      companyName: company?.name ?? "Ihre Firma",
      planName: subscription.planName,
      url: `${origin}${SUBSCRIPTION_PATH}`,
      ...facts,
    });
    // The operator writes, not the company to itself.
    const { sent } = await runAsCompany(OPERATOR_ID, () =>
      sendDashboardMailEach(addresses, content)
    );
    if (!sent.length) await returnNotice(key);
  } catch (error) {
    console.error("BILLING_MAIL_FAILED", kind, error);
    await returnNotice(key);
  }
}

/** „Bitte Rechnung schreiben“, to the admins of the operator. Never throws. */
export async function tellOperator(payment: {
  text: string;
  netCents: number;
  taxCents: number;
}): Promise<void> {
  try {
    const company = await findCompany(currentCompanyId());
    await runAsCompany(OPERATOR_ID, async () => {
      const [origin, addresses] = await Promise.all([
        backgroundOrigin(),
        recipients(),
      ]);
      if (!addresses.length) return;
      await sendDashboardMailEach(
        addresses,
        buildInvoiceDueMail({
          companyName: company?.name ?? "",
          text: payment.text,
          netCents: payment.netCents,
          taxCents: payment.taxCents,
          url: `${origin}/at-AT/dashboard/betreiber/abos`,
        })
      );
    });
  } catch (error) {
    // The amount stands on the page as well.
    console.error("OPERATOR_NOT_TOLD", error);
  }
}
