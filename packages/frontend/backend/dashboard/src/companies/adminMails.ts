/**
 * Mails from the operator to the admins of the company of the frame: about
 * its subscription, its data, its area. Server only.
 */
import User from "../db/models/user";
import { ADMIN_RIGHTS } from "../auth/access";
import type { MailContent } from "../helper/api/email/invitationMail";
import { sendDashboardMailEach } from "../helper/api/email/sendDashboardMail";
import { runAsCompany } from "../platform/companyContext";
import { membersWithRights } from "../platform/companyMembers";
import { isEmail } from "../platform/inputs";
import { OPERATOR_ID } from "../platform/tenant";

/** The admins of the company of the frame and one more, each once. */
export async function adminAddresses(more = ""): Promise<string[]> {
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

/** The operator writes, not the company to itself. To how many it went. */
export async function mailFromOperator(
  addresses: readonly string[],
  content: MailContent
): Promise<number> {
  if (!addresses.length) return 0;
  const { sent } = await runAsCompany(OPERATOR_ID, () =>
    sendDashboardMailEach([...addresses], content)
  );
  return sent.length;
}
